"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import NextLink from "@/components/ui/next-link";
import { ArticleHeader } from "@/components/article/article-header";
import { MarkdownBody } from "@/components/markdown";
import { Button, Loading, SkeletonText, controlClasses } from "@/components/ui";
import {
  BODY_MAX_LENGTH,
  REVISION_STATUS_LABELS,
  STATUS_LABELS,
  submissionProblem,
  type ReviewNoteView,
  TITLE_MAX_LENGTH,
  savableTags,
  type DraftFields,
  type TagOption,
  type TopicGroup,
} from "@/lib/articles/draft";
import { cn } from "@/lib/cn";
import {
  FORMAT_SHORTCUTS,
  altFromFileName,
  applyEdit,
  formatEdit,
  imageMarkdown,
  insertBlock,
  type Selection,
  type TextEdit,
} from "@/lib/editor/format";
import { formatSavedAgo } from "@/lib/editor/time";
import { IMAGE_ACCEPT, isImageType } from "@/lib/media/formats";
import { UploadError, uploadImage } from "@/lib/media/upload-client";
import { routes } from "@/lib/routes";
import type { ArticleStatus, RevisionStatus } from "@needcode/db/enums";
import { useRouter } from "next/navigation";
import {
  previewAction,
  saveDraftAction,
  saveRevisionAction,
  submitAction,
  type PreviewResult,
} from "./actions";
import { ReviewerNote } from "./reviewer-note";
import { CoverImage } from "./cover-image";
import { MarkdownToolbar, type ToolbarAction } from "./markdown-toolbar";
import { TagInput } from "./tag-input";
import { useAutosave } from "./use-autosave";

export type EditorInitial = DraftFields & {
  id: string | null;
  status: ArticleStatus;
  updatedAt: string | null;
  /** Published articles only: the open edit (revision), if any. */
  revision?: { id: string; status: RevisionStatus } | null;
  /** The latest reviewer note on what is being edited. */
  latestNote?: ReviewNoteView | null;
};

type Mode = "write" | "preview";

// A clock for "saved 2 min ago" that ticks every 30 s. Null on the server, so the server and
// the first client render agree.
const TICK_MS = 30_000;
const clock = {
  subscribe(onTick: () => void) {
    const handle = setInterval(onTick, TICK_MS);
    return () => clearInterval(handle);
  },
  now: () => Math.floor(Date.now() / TICK_MS) * TICK_MS,
  server: () => null,
};

const isMod = (event: { ctrlKey: boolean; metaKey: boolean }) => event.ctrlKey || event.metaKey;

/**
 * The article editor: metadata, a Markdown body with a toolbar, Write / Preview tabs and
 * autosave. See docs/editor.md.
 */
export function ArticleEditor({
  initial,
  topics,
  tags,
  uploadsEnabled,
}: {
  initial: EditorInitial;
  topics: TopicGroup[];
  tags: TagOption[];
  uploadsEnabled: boolean;
}) {
  const ids = useId();
  const titleId = `${ids}-title`;
  const topicId = `${ids}-topic`;
  const tagsId = `${ids}-tags`;
  const bodyId = `${ids}-body`;

  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.bodyMarkdown);
  const [coverUrl, setCoverUrl] = useState(initial.coverUrl);
  const [topic, setTopic] = useState(initial.topicId);
  // Ends with a comma so saved proposals count as finished tags (see savableTags).
  const [tagText, setTagText] = useState(
    [...initial.tags, ...initial.proposedTags].map((tag) => `${tag}, `).join(""),
  );
  const knownTags = useMemo(() => new Set(tags.map((tag) => tag.slug)), [tags]);

  const fields = useMemo<DraftFields>(
    () => ({
      title,
      bodyMarkdown: body,
      coverUrl,
      topicId: topic,
      ...savableTags(tagText, knownTags),
    }),
    [title, body, coverUrl, topic, tagText, knownTags],
  );

  // A published article is edited as a revision: title and body only, reviewed before going live.
  const isRevision = initial.status === "PUBLISHED";

  const autosave = useAutosave({
    fields,
    initialId: initial.id,
    initialUpdatedAt: initial.updatedAt,
    saveAction: isRevision ? saveRevisionAction : saveDraftAction,
    onCreated: (id) => {
      // The draft now has an address: a reload opens it instead of a blank editor.
      window.history.replaceState(null, "", routes.editArticle(id));
    },
  });
  const blocked = autosave.problem?.kind === "blocked";
  const fieldError = (field: keyof DraftFields) =>
    autosave.problem?.kind === "invalid" && autosave.problem.field === field
      ? autosave.problem.message
      : undefined;

  // ─── Submit for review ───────────────────────────────────────────────────

  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  async function submit() {
    setSubmitError(null);
    const incomplete = submissionProblem(fields);
    if (incomplete) {
      setSubmitError(incomplete);
      return;
    }
    setSubmitting(true);
    try {
      // Submit exactly what is saved: save everything first, then send that version.
      if (!(await autosave.flush())) {
        setSubmitError("Your latest changes aren't saved yet, so nothing was submitted.");
        return;
      }
      const { id, updatedAt } = autosave.version();
      if (!id) {
        setSubmitError("Write something first.");
        return;
      }
      const result = await submitAction({ id, expectedUpdatedAt: updatedAt });
      if (!result.ok) {
        setSubmitError(result.message);
        return;
      }
      autosave.stop();
      router.push(routes.dashboardSubmitted(id));
    } catch (error) {
      console.warn("Submitting failed:", error);
      setSubmitError("Couldn't reach the server. Nothing was submitted; please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  // "Save draft" and Ctrl/⌘+S: announce the result for screen readers.
  const [manualSaveAt, setManualSaveAt] = useState<number | null>(null);
  function saveNow() {
    setManualSaveAt(Date.now());
    void autosave.saveNow();
  }
  const announce =
    manualSaveAt !== null && autosave.savedAt && autosave.savedAt.getTime() >= manualSaveAt - 1000
      ? "Draft saved."
      : "";

  // Ctrl/⌘+S anywhere on the page saves, instead of the browser's "Save page as".
  const saveNowRef = useRef(saveNow);
  useEffect(() => {
    saveNowRef.current = saveNow;
  });
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (isMod(event) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === "s") {
        event.preventDefault();
        saveNowRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // ─── Body editing ────────────────────────────────────────────────────────

  const bodyRef = useRef<HTMLTextAreaElement>(null);
  /** Selection to restore after React re-renders the textarea with a new value. */
  const pendingSelection = useRef<Selection | null>(null);
  useLayoutEffect(() => {
    const selection = pendingSelection.current;
    if (selection && bodyRef.current) {
      bodyRef.current.setSelectionRange(selection.start, selection.end);
      pendingSelection.current = null;
    }
  }, [body]);

  /**
   * Applies an edit through the browser's editing commands, so Ctrl+Z undoes it. Falls back to
   * setting the value when that isn't available.
   */
  function applyBodyEdit(edit: TextEdit) {
    const element = bodyRef.current;
    if (!element) return;
    const expected = applyEdit(element.value, edit);
    element.focus();
    element.setSelectionRange(edit.from, edit.to);
    let applied = false;
    try {
      applied =
        edit.insert === ""
          ? edit.from === edit.to || document.execCommand("delete")
          : document.execCommand("insertText", false, edit.insert);
    } catch {
      applied = false;
    }
    if (applied && element.value === expected) {
      element.setSelectionRange(edit.selection.start, edit.selection.end);
    } else {
      pendingSelection.current = edit.selection;
      setBody(expected);
    }
  }

  function currentSelection(): Selection {
    const element = bodyRef.current;
    return element
      ? { start: element.selectionStart, end: element.selectionEnd }
      : { start: body.length, end: body.length };
  }

  // ─── Images in the body ──────────────────────────────────────────────────

  const imageInput = useRef<HTMLInputElement>(null);
  const uploadCounter = useRef(0);
  const [uploading, setUploading] = useState(0);
  const [bodyNotice, setBodyNotice] = useState<string | null>(null);

  /** Swaps an upload's placeholder for its result, keeping the writer's cursor where it was. */
  function replacePlaceholder(placeholder: string, replacement: string) {
    const element = bodyRef.current;
    if (!element) return;
    const at = element.value.indexOf(placeholder);
    if (at === -1) return; // The writer deleted it: respect that.
    const delta = replacement.length - placeholder.length;
    if (document.activeElement === element) {
      const shift = (position: number) =>
        position > at ? Math.max(at, position + delta) : position;
      pendingSelection.current = {
        start: shift(element.selectionStart),
        end: shift(element.selectionEnd),
      };
    }
    setBody(
      element.value.slice(0, at) + replacement + element.value.slice(at + placeholder.length),
    );
  }

  async function uploadIntoBody(files: File[]) {
    if (!uploadsEnabled) {
      setBodyNotice("Image uploads aren't set up on this server.");
      return;
    }
    setBodyNotice(null);
    for (const file of files) {
      const alt = altFromFileName(file.name);
      const placeholder = `![Uploading ${alt}… (${++uploadCounter.current})]()`;
      const element = bodyRef.current;
      if (!element) return;
      applyBodyEdit(
        insertBlock(element.value, currentSelection(), placeholder, {
          offset: placeholder.length,
          length: 0,
        }),
      );
      setUploading((count) => count + 1);
      try {
        const image = await uploadImage(file);
        replacePlaceholder(placeholder, imageMarkdown(alt, image.url));
      } catch (error) {
        replacePlaceholder(placeholder, "");
        setBodyNotice(
          error instanceof UploadError ? error.message : "The upload failed. Please try again.",
        );
      } finally {
        setUploading((count) => count - 1);
      }
    }
  }

  function onToolbarAction(action: ToolbarAction) {
    if (action === "image") {
      if (!uploadsEnabled) setBodyNotice("Image uploads aren't set up on this server.");
      else imageInput.current?.click();
      return;
    }
    const element = bodyRef.current;
    if (!element) return;
    applyBodyEdit(formatEdit(action, element.value, currentSelection()));
  }

  function onBodyKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!isMod(event) || event.altKey || event.shiftKey) return;
    const action = FORMAT_SHORTCUTS[event.key.toLowerCase()];
    if (!action) return;
    event.preventDefault();
    applyBodyEdit(formatEdit(action, event.currentTarget.value, currentSelection()));
  }

  function imageFiles(list: FileList | null | undefined): File[] {
    return Array.from(list ?? []).filter((file) => isImageType(file.type));
  }

  function onBodyPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = imageFiles(event.clipboardData?.files);
    if (files.length === 0) return;
    event.preventDefault();
    void uploadIntoBody(files);
  }

  function onBodyDrop(event: DragEvent<HTMLTextAreaElement>) {
    const files = imageFiles(event.dataTransfer?.files);
    if (files.length === 0) return;
    event.preventDefault();
    void uploadIntoBody(files);
  }

  // ─── Write / Preview ─────────────────────────────────────────────────────

  const [mode, setMode] = useState<Mode>("write");
  const [preview, setPreview] = useState<{ source: string; result: PreviewResult } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const tabRefs = useRef<Record<Mode, HTMLButtonElement | null>>({ write: null, preview: null });

  async function selectMode(next: Mode) {
    setMode(next);
    if (next !== "preview") return;
    const source = body;
    if (preview?.source === source && preview.result.ok) return;
    setPreviewLoading(true);
    try {
      setPreview({ source, result: await previewAction(source) });
    } catch (error) {
      console.warn("Preview failed:", error);
      setPreview({
        source,
        result: {
          ok: false,
          message: "Couldn't render the preview. Check your connection and try again.",
        },
      });
    } finally {
      setPreviewLoading(false);
    }
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next: Mode =
      event.key === "Home"
        ? "write"
        : event.key === "End"
          ? "preview"
          : mode === "write"
            ? "preview"
            : "write";
    void selectMode(next);
    tabRefs.current[next]?.focus();
  }

  // ─── Status ──────────────────────────────────────────────────────────────

  const now = useSyncExternalStore(clock.subscribe, clock.now, clock.server);
  let saveText: string;
  if (autosave.saving) saveText = "saving…";
  else if (autosave.dirty) saveText = "unsaved changes";
  else if (autosave.savedAt)
    saveText = now === null ? "saved" : `saved ${formatSavedAgo(autosave.savedAt, now)}`;
  else saveText = "not saved yet";

  const tabClasses = (selected: boolean) =>
    cn(
      "h-9 cursor-pointer rounded-[7px] border-0 px-4 text-sm font-semibold text-text",
      selected ? "bg-surface shadow-sm" : "bg-transparent hover:bg-surface/60",
    );

  return (
    <main className="flex flex-1 flex-col">
      <div className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-page flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3 sm:px-6">
          <h1 className="m-0 font-sans text-[15px] font-normal text-muted">
            {isRevision ? "Edit published post" : initial.id ? "Edit post" : "Create post"}
          </h1>
          <NextLink
            href={routes.dashboard}
            className="inline-flex min-h-11 items-center text-[15px] text-accent-text"
          >
            My articles
          </NextLink>
          <div
            role="tablist"
            aria-label="Editor mode"
            className="ml-auto flex gap-1 rounded-control bg-sunk p-1"
          >
            {(["write", "preview"] as const).map((tab) => (
              <button
                key={tab}
                ref={(element) => {
                  tabRefs.current[tab] = element;
                }}
                type="button"
                role="tab"
                id={`${ids}-tab-${tab}`}
                aria-selected={mode === tab}
                aria-controls={`${ids}-panel-${tab}`}
                tabIndex={mode === tab ? 0 : -1}
                onClick={() => void selectMode(tab)}
                onKeyDown={onTabKeyDown}
                className={tabClasses(mode === tab)}
              >
                {tab === "write" ? "Write" : "Preview"}
              </button>
            ))}
          </div>
          <Button
            variant="secondary"
            onClick={saveNow}
            disabled={blocked}
            aria-keyshortcuts="Control+S Meta+S"
          >
            Save draft
          </Button>
          <Button onClick={() => void submit()} disabled={blocked || submitting}>
            {submitting
              ? "Submitting…"
              : isRevision
                ? "Submit edit for review"
                : "Submit for review"}
          </Button>
        </div>
      </div>

      <div className="mx-auto box-border flex w-full max-w-page flex-wrap items-start gap-6 px-4 pt-6 pb-16 sm:px-6">
        <div className="min-w-0 flex-[999_1_640px] overflow-hidden rounded-card-lg border border-border bg-surface">
          <div
            role="tabpanel"
            id={`${ids}-panel-write`}
            aria-labelledby={`${ids}-tab-write`}
            hidden={mode !== "write"}
          >
            <form
              className="flex flex-col gap-5 p-5 sm:p-8"
              onSubmit={(event) => {
                event.preventDefault();
                saveNow();
              }}
            >
              {isRevision ? (
                <p className="m-0 rounded-control bg-accent-soft px-4 py-3 text-sm leading-relaxed text-text">
                  This article is published. Your changes are saved as an edit that goes to the
                  reviewers; the published version stays up until they approve it. Only the title
                  and text can be edited: the cover, topic and tags stay as they are.
                </p>
              ) : (
                <CoverImage
                  url={coverUrl}
                  onChange={setCoverUrl}
                  uploadsEnabled={uploadsEnabled}
                  serverError={fieldError("coverUrl")}
                />
              )}

              <div className="flex flex-col gap-1.5">
                <label htmlFor={titleId} className="text-[13px] font-semibold text-muted">
                  Title
                </label>
                <textarea
                  id={titleId}
                  rows={1}
                  value={title}
                  maxLength={TITLE_MAX_LENGTH}
                  placeholder="New article title"
                  onChange={(event) => setTitle(event.target.value.replace(/\n/g, " "))}
                  onKeyDown={(event) => {
                    // A title is one line: Enter saves instead of adding a newline.
                    if (event.key === "Enter") {
                      event.preventDefault();
                      saveNow();
                    }
                  }}
                  aria-invalid={fieldError("title") ? true : undefined}
                  className="field-sizing-content resize-none border-0 border-b border-border bg-transparent pt-1.5 pb-3 font-serif text-[28px] leading-tight font-semibold text-text outline-offset-4 placeholder:text-muted sm:text-[34px]"
                />
                {fieldError("title") ? (
                  <p className="m-0 text-[13px] font-medium text-accent-text">
                    {fieldError("title")}
                  </p>
                ) : null}
              </div>

              {isRevision ? null : (
                <div className="flex flex-wrap gap-4">
                  <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5">
                    <label htmlFor={topicId} className="text-[13px] font-semibold text-muted">
                      Topic
                    </label>
                    <select
                      id={topicId}
                      value={topic ?? ""}
                      onChange={(event) => setTopic(event.target.value || null)}
                      aria-describedby={`${topicId}-hint`}
                      aria-invalid={fieldError("topicId") ? true : undefined}
                      className={cn(controlClasses, "h-11 px-3")}
                    >
                      <option value="">No topic, just a post</option>
                      {topics.map((group) => (
                        <optgroup key={group.id} label={group.track}>
                          {group.topics.map((option) => (
                            <option key={option.id} value={option.id}>
                              {group.track} › {option.title}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                    <p id={`${topicId}-hint`} className="m-0 text-[13px] text-muted">
                      {fieldError("topicId") ??
                        "Picking a topic lets admins feature your article for it."}
                    </p>
                  </div>
                  <div className="min-w-0 flex-[1_1_260px]">
                    <TagInput
                      id={tagsId}
                      value={tagText}
                      onChange={setTagText}
                      options={tags}
                      serverError={fieldError("tags")}
                    />
                  </div>
                </div>
              )}

              <div className="overflow-hidden rounded-xl border border-border">
                <MarkdownToolbar
                  controls={bodyId}
                  onAction={onToolbarAction}
                  busy={uploading > 0}
                />
                <label htmlFor={bodyId} className="sr-only">
                  Article body in Markdown
                </label>
                <textarea
                  ref={bodyRef}
                  id={bodyId}
                  rows={18}
                  value={body}
                  maxLength={BODY_MAX_LENGTH}
                  spellCheck
                  placeholder={"## Requirements\n\nWrite your article in Markdown…"}
                  onChange={(event) => setBody(event.target.value)}
                  onKeyDown={onBodyKeyDown}
                  onPaste={onBodyPaste}
                  onDrop={onBodyDrop}
                  aria-describedby={`${bodyId}-hint`}
                  aria-invalid={fieldError("bodyMarkdown") ? true : undefined}
                  className="block min-h-80 w-full resize-y border-0 bg-surface px-[18px] py-4 font-mono text-sm leading-[1.7] text-text placeholder:text-muted"
                />
                <input
                  ref={imageInput}
                  type="file"
                  accept={IMAGE_ACCEPT}
                  multiple
                  hidden
                  onChange={(event) => {
                    const files = imageFiles(event.target.files);
                    event.target.value = "";
                    if (files.length > 0) void uploadIntoBody(files);
                  }}
                />
              </div>
              <p id={`${bodyId}-hint`} className="-mt-3 mb-0 text-[13px] text-muted">
                Markdown, with code blocks, tables, callouts and <code>```mermaid</code> diagrams.
                Paste or drop images to upload them.
              </p>
              {bodyNotice || fieldError("bodyMarkdown") ? (
                <p role="alert" className="m-0 text-[13px] font-medium text-accent-text">
                  {bodyNotice ?? fieldError("bodyMarkdown")}
                </p>
              ) : null}

              <p className="m-0 rounded-control bg-sunk px-4 py-3 text-[13px] leading-relaxed text-muted">
                When it&apos;s published, your article&apos;s text is shared under{" "}
                <a
                  href="https://creativecommons.org/licenses/by-sa/4.0/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-accent-text underline underline-offset-4"
                >
                  CC BY-SA 4.0
                </a>
                : anyone may reuse it with credit to you, under the same licence. Only submit
                writing you have the right to share.
              </p>
            </form>
          </div>

          <div
            role="tabpanel"
            id={`${ids}-panel-preview`}
            aria-labelledby={`${ids}-tab-preview`}
            aria-busy={previewLoading}
            hidden={mode !== "preview"}
            className="flex flex-col gap-6 p-5 sm:p-8"
          >
            {mode === "preview" ? (
              <>
                <ArticleHeader
                  as="h2"
                  title={title.trim()}
                  coverUrl={coverUrl}
                  tags={fields.tags}
                />
                {previewLoading ? (
                  <Loading label="Rendering preview…">
                    <SkeletonText lines={6} />
                  </Loading>
                ) : preview && !preview.result.ok ? (
                  <p role="alert" className="m-0 font-medium text-accent-text">
                    {preview.result.message}
                  </p>
                ) : preview && preview.result.ok ? (
                  body.trim() === "" ? (
                    <p className="m-0 text-muted">Nothing to preview yet. Write something first.</p>
                  ) : (
                    <>
                      <p className="m-0 text-sm text-muted">
                        {preview.result.readingMinutes} min read
                      </p>
                      <MarkdownBody
                        html={preview.result.html}
                        hasMermaid={preview.result.hasMermaid}
                      />
                    </>
                  )
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        <aside className="flex min-w-0 flex-[1_1_280px] flex-col gap-4">
          <section
            aria-labelledby={`${ids}-status`}
            className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-5"
          >
            <h2
              id={`${ids}-status`}
              className="m-0 font-sans text-[13px] font-semibold tracking-[0.06em] text-muted uppercase"
            >
              Status
            </h2>
            <p className="m-0 flex flex-wrap items-center gap-2 text-[15px]">
              <span aria-hidden="true" className="size-2.5 rounded-full bg-muted" />
              <strong>
                {isRevision
                  ? REVISION_STATUS_LABELS[initial.revision?.status ?? "DRAFT"]
                  : STATUS_LABELS[initial.status]}
              </strong>
              <span className="text-muted">· {saveText}</span>
            </p>
            {autosave.problem ? (
              <p
                role="alert"
                className="m-0 text-[13px] leading-normal font-medium text-accent-text"
              >
                {autosave.problem.message}
              </p>
            ) : null}
            {submitError ? (
              <p
                role="alert"
                className="m-0 text-[13px] leading-normal font-medium text-accent-text"
              >
                {submitError}
              </p>
            ) : null}
            <p className="sr-only" aria-live="polite">
              {announce}
            </p>
            {initial.latestNote && initial.latestNote.decision === "CHANGES_REQUESTED" ? (
              <ReviewerNote note={initial.latestNote} />
            ) : null}
          </section>

          <section
            aria-labelledby={`${ids}-featuring`}
            className="rounded-card border border-border bg-surface p-5"
          >
            <h2 id={`${ids}-featuring`} className="m-0 mb-3 text-xl font-semibold">
              How featuring works
            </h2>
            <ol className="m-0 flex list-decimal flex-col gap-2.5 pl-5 text-sm leading-normal">
              <li>Submit your article for a topic.</li>
              <li>Reviewers read it and may ask for changes.</li>
              <li>
                If it beats the current featured article, it takes its place. The earlier article
                stays under “Other approaches”.
              </li>
              <li>
                You earn a{" "}
                <strong className="text-accent-text underline underline-offset-4">
                  Featured Author
                </strong>{" "}
                badge on your profile.
              </li>
            </ol>
          </section>

          <section
            aria-labelledby={`${ids}-tips`}
            className="rounded-card border border-border bg-surface p-5"
          >
            <h2 id={`${ids}-tips`} className="m-0 mb-2.5 text-xl font-semibold">
              Writing tips
            </h2>
            <ul className="m-0 flex list-disc flex-col gap-2 pl-5 text-sm leading-normal text-muted">
              <li>Start with requirements and scale numbers.</li>
              <li>Draw one diagram per major decision.</li>
              <li>End with trade-offs you would mention in an interview.</li>
            </ul>
          </section>

          <section
            aria-labelledby={`${ids}-keys`}
            className="rounded-card border border-border bg-surface p-5"
          >
            <h2 id={`${ids}-keys`} className="m-0 mb-2.5 text-xl font-semibold">
              Keyboard shortcuts
            </h2>
            <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
              {[
                ["Ctrl/⌘ + S", "Save draft"],
                ["Ctrl/⌘ + B", "Bold"],
                ["Ctrl/⌘ + I", "Italic"],
                ["Ctrl/⌘ + K", "Link"],
                ["Ctrl/⌘ + E", "Code"],
                ["← →", "Move between toolbar buttons or tabs"],
              ].map(([keys, what]) => (
                <div key={keys} className="contents">
                  <dt>
                    <kbd className="rounded bg-sunk px-1.5 py-0.5 font-mono text-[13px]">
                      {keys}
                    </kbd>
                  </dt>
                  <dd className="m-0 text-muted">{what}</dd>
                </div>
              ))}
            </dl>
          </section>
        </aside>
      </div>
    </main>
  );
}
