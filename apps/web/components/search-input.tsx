"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";

const DEBOUNCE_MS = 200;
const MIN_LENGTH = 2;

/**
 * The search box, with suggestions while typing from GET /api/search/suggest, shown through the
 * browser's own <datalist> (keyboard and screen-reader support built in). Picking a suggestion
 * submits the form. Without JavaScript it's a plain search input.
 */
export function SearchInput({ id, ...props }: ComponentProps<"input"> & { id: string }) {
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [value, setValue] = useState(String(props.defaultValue ?? ""));
  const typed = useRef(false);

  useEffect(() => {
    const q = value.trim();
    if (!typed.current || q.length < MIN_LENGTH) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(`/api/search/suggest?q=${encodeURIComponent(q)}`, { signal: controller.signal })
        .then((response) => (response.ok ? response.json() : { suggestions: [] }))
        .then((data: { suggestions: string[] }) => setSuggestions(data.suggestions))
        .catch(() => {}); // aborted or offline: keep the old list
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  return (
    <>
      <input
        {...props}
        id={id}
        list={`${id}-suggestions`}
        autoComplete="off"
        onChange={(event) => {
          const next = event.target.value;
          // Picking from the datalist replaces the text (Safari fires a plain Event instead).
          const native = event.nativeEvent as InputEvent;
          const picked = native.inputType === "insertReplacementText" || !native.inputType;
          if (picked && suggestions.includes(next)) event.target.form?.requestSubmit();
          typed.current = true;
          setValue(next);
        }}
      />
      <datalist id={`${id}-suggestions`}>
        {suggestions.map((suggestion) => (
          <option key={suggestion} value={suggestion} />
        ))}
      </datalist>
    </>
  );
}
