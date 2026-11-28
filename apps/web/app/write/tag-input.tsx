"use client";

import { useRef } from "react";
import { controlClasses } from "@/components/ui";
import { MAX_TAGS, normalizeTag, parseTagList, type TagOption } from "@/lib/articles/draft";
import { cn } from "@/lib/cn";

/** How many suggestions to show for the tag being typed. */
const SUGGESTIONS = 6;

/**
 * Up to four tags as a comma-separated list, as in the design. Only existing tags can be used;
 * suggestions for the tag being typed are buttons that complete it. Tags that don't exist, or
 * past the fourth, are pointed out and left out of the draft rather than failing the save.
 */
export function TagInput({
  id,
  value,
  onChange,
  options,
  serverError,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  options: TagOption[];
  serverError?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const known = new Set(options.map((option) => option.slug));
  const tags = parseTagList(value);
  const unknown = tags.filter((tag) => !known.has(tag));
  const usable = tags.filter((tag) => known.has(tag));

  // The tag being typed: whatever follows the last comma.
  const lastComma = value.lastIndexOf(",");
  const typing = normalizeTag(value.slice(lastComma + 1));
  const chosen = new Set(tags.slice(0, -1).concat(typing && known.has(typing) ? [typing] : []));
  const suggestions =
    typing && usable.length <= MAX_TAGS
      ? options
          .filter(
            (option) =>
              !chosen.has(option.slug) &&
              option.slug !== typing &&
              (option.slug.includes(typing) || option.name.toLowerCase().includes(typing)),
          )
          .slice(0, SUGGESTIONS)
      : [];

  function complete(slug: string) {
    const before = lastComma === -1 ? "" : `${value.slice(0, lastComma + 1)} `;
    onChange(`${before.trimStart()}${slug}, `);
    input.current?.focus();
  }

  let problem: string | null = null;
  if (unknown.length > 0) {
    problem = `${unknown.map((tag) => `#${tag}`).join(", ")} ${unknown.length === 1 ? "isn't a tag" : "aren't tags"} yet, so ${unknown.length === 1 ? "it" : "they"} won't be saved. Pick from the suggestions.`;
  } else if (usable.length > MAX_TAGS) {
    problem = `Only the first ${MAX_TAGS} tags are saved.`;
  } else if (serverError) {
    problem = serverError;
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-semibold text-muted">
        Tags (up to {MAX_TAGS})
      </label>
      <input
        ref={input}
        id={id}
        type="text"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        placeholder="systemdesign, caching"
        aria-invalid={problem ? true : undefined}
        aria-describedby={`${id}-hint${problem ? ` ${id}-problem` : ""}`}
        className={cn(controlClasses, "h-11 px-3")}
      />
      <p id={`${id}-hint`} className="m-0 text-[13px] text-muted">
        Separate tags with commas.
      </p>
      {suggestions.length > 0 ? (
        <div role="group" aria-label="Suggested tags" className="flex flex-wrap gap-1.5">
          {suggestions.map((option) => (
            <button
              key={option.slug}
              type="button"
              onClick={() => complete(option.slug)}
              className="min-h-11 cursor-pointer rounded-full border border-border bg-transparent px-3.5 text-sm text-text hover:bg-sunk"
            >
              #{option.slug}
              {option.name.toLowerCase() !== option.slug ? (
                <span className="text-muted"> · {option.name}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
      {problem ? (
        <p
          id={`${id}-problem`}
          role="status"
          className="m-0 text-[13px] font-medium text-accent-text"
        >
          {problem}
        </p>
      ) : null}
    </div>
  );
}
