"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { hasContent, type DraftField, type DraftFields } from "@/lib/articles/draft";
import type { saveDraftAction } from "./actions";

/** Save this long after the last change. */
export const AUTOSAVE_DELAY_MS = 1500;
/** Waits before retrying after a network error. The last one repeats. */
const RETRY_DELAYS_MS = [2_000, 5_000, 10_000, 30_000];

export type SaveProblem =
  | { kind: "retrying"; message: string }
  /** The server refused these fields (e.g. a cover that's gone). Fixing them saves again. */
  | { kind: "invalid"; message: string; field?: DraftField }
  /** Autosave has stopped: another tab saved, the draft is gone, or it was submitted. */
  | { kind: "blocked"; message: string };

type Options = {
  fields: DraftFields;
  initialId: string | null;
  initialUpdatedAt: string | null;
  /** Called once, when a new draft is first saved and gets its id. */
  onCreated: (id: string) => void;
  /** The server action that saves: `saveDraftAction`, or `saveRevisionAction` for a published article. */
  saveAction: typeof saveDraftAction;
};

/**
 * Saves the draft a moment after each change, one save at a time, and keeps a change made
 * during a save for the next one. Saves are compare-and-set on `updatedAt`, so two tabs can't
 * silently overwrite each other. Also saves when the tab is hidden, and warns before leaving
 * with unsaved changes. See docs/editor.md.
 */
export function useAutosave({
  fields,
  initialId,
  initialUpdatedAt,
  onCreated,
  saveAction,
}: Options) {
  const [savedJson, setSavedJson] = useState(() => JSON.stringify(fields));
  const [savedAt, setSavedAt] = useState<Date | null>(() =>
    initialUpdatedAt ? new Date(initialUpdatedAt) : null,
  );
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<SaveProblem | null>(null);

  const json = JSON.stringify(fields);
  const dirty = json !== savedJson;

  // Mutable state the save loop reads; kept in refs so the loop never sees stale values.
  const latest = useRef({ fields, json });
  const saved = useRef({ json: savedJson, id: initialId, updatedAt: initialUpdatedAt });
  const inFlight = useRef(false);
  const again = useRef(false);
  const blocked = useRef(false);
  const retries = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Settles when the save in flight finishes. */
  const running = useRef<Promise<void> | null>(null);
  const onCreatedRef = useRef(onCreated);
  const saveActionRef = useRef(saveAction);

  useEffect(() => {
    latest.current = { fields, json };
    onCreatedRef.current = onCreated;
    saveActionRef.current = saveAction;
  });

  const save = useCallback(() => {
    const run = async (): Promise<void> => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (blocked.current) return;
      if (inFlight.current) {
        again.current = true;
        return;
      }
      const snapshot = latest.current;
      if (snapshot.json === saved.current.json) return;
      // Don't create an empty draft just because the page was opened.
      if (!saved.current.id && !hasContent(snapshot.fields)) return;

      inFlight.current = true;
      let finished = () => {};
      running.current = new Promise((resolve) => {
        finished = resolve;
      });
      setSaving(true);
      let retryIn: number | null = null;
      try {
        const result = await saveActionRef.current({
          id: saved.current.id,
          expectedUpdatedAt: saved.current.updatedAt,
          fields: snapshot.fields,
        });
        if (result.ok) {
          const isNew = !saved.current.id;
          saved.current = { json: snapshot.json, id: result.id, updatedAt: result.updatedAt };
          retries.current = 0;
          setSavedJson(snapshot.json);
          setSavedAt(new Date(result.updatedAt));
          setProblem(null);
          if (isNew) onCreatedRef.current(result.id);
        } else if (result.problem === "invalid") {
          setProblem({ kind: "invalid", message: result.message, field: result.field });
        } else if (result.problem === "rate_limited") {
          setProblem({ kind: "retrying", message: result.message });
          retryIn = 30_000;
        } else if (result.problem === "signed_out") {
          // Signing in again in another tab fixes it; the next change or "Save draft" retries.
          setProblem({ kind: "invalid", message: result.message });
        } else {
          blocked.current = true;
          setProblem({ kind: "blocked", message: result.message });
        }
      } catch (error) {
        console.warn("Saving the draft failed:", error);
        retryIn = RETRY_DELAYS_MS[Math.min(retries.current, RETRY_DELAYS_MS.length - 1)] ?? 30_000;
        retries.current++;
        setProblem({
          kind: "retrying",
          message:
            "Couldn't reach the server. Your changes are kept here and will be saved when it's back.",
        });
      } finally {
        inFlight.current = false;
        running.current = null;
        finished();
        setSaving(false);
      }

      if (again.current) {
        again.current = false;
        void run();
      } else if (retryIn !== null) {
        timer.current = setTimeout(() => void run(), retryIn);
      }
    };
    return run();
  }, []);

  // Debounced autosave after each change.
  useEffect(() => {
    if (!dirty) return;
    const handle = setTimeout(() => void save(), AUTOSAVE_DELAY_MS);
    return () => clearTimeout(handle);
  }, [json, dirty, save]);

  // Leaving the page: save straight away when the tab is hidden, and warn on unload.
  useEffect(() => {
    if (!dirty && !saving) return;
    const onHide = () => {
      if (document.visibilityState === "hidden") void save();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [dirty, saving, save]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  /**
   * Saves now and waits until everything typed so far is saved. True when it is; false when
   * saving failed or autosave has stopped (the problem says why).
   */
  const flush = useCallback(async (): Promise<boolean> => {
    for (let attempt = 0; attempt < 4; attempt++) {
      while (running.current) await running.current;
      if (blocked.current) return false;
      if (latest.current.json === saved.current.json) return true;
      await save();
    }
    return !blocked.current && latest.current.json === saved.current.json;
  }, [save]);

  /** The saved article's id and version, for submitting exactly what was saved. */
  const version = useCallback(
    () => ({ id: saved.current.id, updatedAt: saved.current.updatedAt }),
    [],
  );

  /** Stops autosaving (after the work was submitted). */
  const stop = useCallback(() => {
    blocked.current = true;
    if (timer.current) clearTimeout(timer.current);
  }, []);

  return { dirty, saving, savedAt, problem, saveNow: save, flush, version, stop };
}
