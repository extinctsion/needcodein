// Markdown formatting for the editor toolbar and shortcuts. Pure functions over the text and
// the selection, so they are easy to test; the editor applies the result to the textarea.

/** A text selection: `start` ≤ `end`, as in `textarea.selectionStart/End`. */
export type Selection = { start: number; end: number };

/**
 * Replace `text.slice(from, to)` with `insert`, then select `selection` (positions in the new
 * text). Small edits instead of the whole new value keep the browser's undo history useful.
 */
export type TextEdit = { from: number; to: number; insert: string; selection: Selection };

export type FormatAction = "bold" | "italic" | "heading" | "link" | "code" | "mermaid";

/** Applies an edit to a string. The editor does the same to the textarea. */
export function applyEdit(text: string, edit: TextEdit): string {
  return text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
}

/** `**bold**` or `_italic_`: wraps the selection, or unwraps it if it is already wrapped. */
function toggleWrap(text: string, { start, end }: Selection, marker: string, placeholder: string) {
  const m = marker.length;
  // Already wrapped, with the markers inside or just outside the selection: unwrap.
  const selected = text.slice(start, end);
  if (selected.length >= 2 * m && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(m, -m);
    return { from: start, to: end, insert: inner, selection: { start, end: start + inner.length } };
  }
  if (text.slice(start - m, start) === marker && text.slice(end, end + m) === marker) {
    return {
      from: start - m,
      to: end + m,
      insert: selected,
      selection: { start: start - m, end: end - m },
    };
  }
  // Wrap. Keep surrounding spaces outside the markers: "**word** " not "**word **".
  const lead = selected.length - selected.trimStart().length;
  const trail = selected.length - selected.trimEnd().length;
  const core = selected.trim() || placeholder;
  const insert =
    selected.slice(0, lead) + marker + core + marker + selected.slice(selected.length - trail);
  const coreStart = start + lead + m;
  return {
    from: start,
    to: end,
    insert,
    selection: { start: coreStart, end: coreStart + core.length },
  };
}

/** Start and end of the lines the selection touches. */
function lineRange(text: string, { start, end }: Selection) {
  const lineStart = text.lastIndexOf("\n", start - 1) + 1;
  // A selection ending right after a newline doesn't include the next line.
  const effectiveEnd = end > start && text[end - 1] === "\n" ? end - 1 : end;
  const next = text.indexOf("\n", effectiveEnd);
  return { lineStart, lineEnd: next === -1 ? text.length : next };
}

/** `## ` on each selected line; removes it if every line already has it. Replaces `#`/`###`. */
function toggleHeading(text: string, selection: Selection): TextEdit {
  const { lineStart, lineEnd } = lineRange(text, selection);
  const lines = text.slice(lineStart, lineEnd).split("\n");
  const allH2 = lines.every((line) => /^## /.test(line));
  const changed = lines.map((line) =>
    allH2 ? line.replace(/^## /, "") : `## ${line.replace(/^#{1,6}\s*/, "")}`,
  );
  const insert = changed.join("\n");
  if (lines.length === 1 && !allH2 && changed[0] === "## ") {
    // Empty line: leave the cursor after the marker, ready to type.
    return {
      from: lineStart,
      to: lineEnd,
      insert,
      selection: { start: lineStart + 3, end: lineStart + 3 },
    };
  }
  return {
    from: lineStart,
    to: lineEnd,
    insert,
    selection: { start: lineStart, end: lineStart + insert.length },
  };
}

/** `[text](https://)` with the URL part selected, ready to paste over. */
function link(text: string, { start, end }: Selection): TextEdit {
  const selected = text.slice(start, end);
  // A selected URL becomes the target, with the label selected instead.
  if (/^https?:\/\/\S+$/.test(selected)) {
    const insert = `[link text](${selected})`;
    return { from: start, to: end, insert, selection: { start: start + 1, end: start + 10 } };
  }
  const label = selected || "link text";
  const insert = `[${label}](https://)`;
  const urlStart = start + label.length + 3;
  return {
    from: start,
    to: end,
    insert,
    selection: selected
      ? { start: urlStart, end: urlStart + "https://".length }
      : { start: start + 1, end: start + 1 + label.length },
  };
}

/**
 * A block (code fence, diagram, image) on lines of its own: blank lines are added around it
 * as needed, so it never runs into a paragraph.
 */
export function insertBlock(
  text: string,
  { start, end }: Selection,
  block: string,
  select: { offset: number; length: number },
): TextEdit {
  const before = text.slice(0, start);
  const after = text.slice(end);
  const lead =
    before === "" || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
  const trail =
    after === "" || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
  const insert = lead + block + trail;
  const at = start + lead.length + select.offset;
  return { from: start, to: end, insert, selection: { start: at, end: at + select.length } };
}

/** Inline `code` for a selection within one line; a fenced block otherwise. */
function code(text: string, selection: Selection): TextEdit {
  const selected = text.slice(selection.start, selection.end);
  if (selected && !selected.includes("\n")) return toggleWrap(text, selection, "`", "code");
  const body = selected.replace(/\n$/, "") || "code";
  // Select the language slot when wrapping existing code; otherwise the placeholder body.
  return selected
    ? insertBlock(text, selection, "```\n" + body + "\n```", { offset: 3, length: 0 })
    : insertBlock(text, selection, "```\n" + body + "\n```", { offset: 4, length: body.length });
}

export const MERMAID_TEMPLATE = "flowchart LR\n  A[Client] --> B[Service] --> C[(Database)]";

function mermaid(text: string, selection: Selection): TextEdit {
  const selected = text.slice(selection.start, selection.end).replace(/\n$/, "");
  const body = selected || MERMAID_TEMPLATE;
  return insertBlock(text, selection, "```mermaid\n" + body + "\n```", {
    offset: "```mermaid\n".length,
    length: body.length,
  });
}

/** The edit for a toolbar button or shortcut. */
export function formatEdit(action: FormatAction, text: string, selection: Selection): TextEdit {
  switch (action) {
    case "bold":
      return toggleWrap(text, selection, "**", "bold text");
    case "italic":
      return toggleWrap(text, selection, "_", "italic text");
    case "heading":
      return toggleHeading(text, selection);
    case "link":
      return link(text, selection);
    case "code":
      return code(text, selection);
    case "mermaid":
      return mermaid(text, selection);
  }
}

/** Alt text from a file name: "fan-out_diagram.png" → "fan out diagram". */
export function altFromFileName(name: string): string {
  return (
    name
      .replace(/\.[a-z0-9]+$/i, "")
      .replace(/[-_]+/g, " ")
      .replace(/[[\]()\\]/g, "")
      .trim()
      .slice(0, 100) || "image"
  );
}

/** Markdown for an uploaded image. Brackets in the alt text are removed so it can't break out. */
export function imageMarkdown(alt: string, url: string): string {
  const safeUrl = url.replace(
    /[()\s<>]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`,
  );
  return `![${alt.replace(/[[\]\\]/g, "")}](${safeUrl})`;
}

/** Keyboard shortcuts, by `event.key` (lowercase) with Ctrl or ⌘. Shown in the editor's help. */
export const FORMAT_SHORTCUTS: Record<string, FormatAction> = {
  b: "bold",
  i: "italic",
  k: "link",
  e: "code",
};
