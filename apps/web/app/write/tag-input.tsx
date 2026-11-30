"use client";

import { useRef } from "react";
import { controlClasses } from "@/components/ui";
import {
  MAX_PROPOSED_TAGS,
  MAX_TAGS,
  isValidTag,
  normalizeTag,
  parseTagList,
  savableTags,
  type TagOption,
} from "@/lib/articles/draft";
import { cn } from "@/lib/cn";

/** How many suggestions to show for the tag being typed. */
const SUGGESTIONS = 6;

/**
 * Up to four tags as a comma-separated list, as in the design. Suggestions for the tag being
 * typed are buttons that complete it. A tag that doesn't exist yet is proposed (up to two), shown
 * as a "New, needs approval" chip; anything past the limits is pointed out and left out of the
 * draft rather than failing the save.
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
  const usable = tags.filter((tag) => known.has(tag));
  const saved = savableTags(value, known);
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

  function remove(slug: string) {
    const rest = tags.filter((tag) => tag !== slug);
    // Keep the tag being typed unfinished, so it isn't proposed before its comma.
    onChange(rest.length === 0 ? "" : `${rest.join(", ")}${typing ? "" : ", "}`);
    input.current?.focus();
  }

  const left = tags.filter(
    (tag) => !saved.tags.includes(tag) && !saved.proposedTags.includes(tag) && tag !== typing,
  );
  const invalid = left.filter((tag) => !isValidTag(tag));
  let problem: string | null = null;
  if (invalid.length > 0) {
    problem = `${invalid.map((tag) => `“${tag}”`).join(", ")} ${invalid.length === 1 ? "isn't a valid tag" : "aren't valid tags"}: use letters, digits and hyphens, up to 30 characters.`;
  } else if (left.length > 0) {
    problem = `${left.map((tag) => `#${tag}`).join(", ")} won't be saved: use up to ${MAX_TAGS} tags, at most ${MAX_PROPOSED_TAGS} of them new.`;
  } else if (serverError) {
    problem = serverError;
  } else if (typing && !known.has(typing) && suggestions.length === 0 && isValidTag(typing)) {
    problem = `#${typing} isn't a tag yet. Type a comma after it to propose it.`;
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
        Separate tags with commas. New tags are reviewed before they appear.
      </p>
      {saved.proposedTags.length > 0 ? (
        <ul aria-label="Proposed tags" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
          {saved.proposedTags.map((tag) => (
            <li
              key={tag}
              className="inline-flex items-center gap-1 rounded-full border border-dashed border-accent py-0.5 pr-0.5 pl-3.5 text-sm text-text"
            >
              #{tag}
              <span className="text-[13px] text-accent-text"> · New, needs approval</span>
              <button
                type="button"
                onClick={() => remove(tag)}
                aria-label={`Remove proposed tag #${tag}`}
                className="inline-flex size-11 cursor-pointer items-center justify-center rounded-full border-0 bg-transparent text-lg text-muted hover:bg-sunk hover:text-text"
              >
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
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
