"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import type { FormatAction } from "@/lib/editor/format";

export type ToolbarAction = FormatAction | "image";

type Tool = { action: ToolbarAction; label: string; text: string; shortcut?: string };

const TOOLS: Tool[] = [
  { action: "bold", label: "Bold", text: "B", shortcut: "B" },
  { action: "italic", label: "Italic", text: "I", shortcut: "I" },
  { action: "heading", label: "H2 heading", text: "H2" },
  { action: "link", label: "Link", text: "link", shortcut: "K" },
  { action: "code", label: "Code", text: "</>", shortcut: "E" },
  { action: "image", label: "Upload an image", text: "image" },
  { action: "mermaid", label: "Mermaid diagram", text: "mermaid" },
];

/**
 * The formatting toolbar. One Tab stop: arrow keys, Home and End move between buttons
 * (the ARIA toolbar pattern), so keyboard users aren't made to tab through every button.
 */
export function MarkdownToolbar({
  controls,
  onAction,
  busy,
}: {
  /** Id of the textarea the toolbar edits. */
  controls: string;
  onAction: (action: ToolbarAction) => void;
  /** Image upload in progress: its button says so. */
  busy?: boolean;
}) {
  const [active, setActive] = useState(0);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const last = TOOLS.length - 1;
    const next =
      event.key === "ArrowRight"
        ? active === last
          ? 0
          : active + 1
        : event.key === "ArrowLeft"
          ? active === 0
            ? last
            : active - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    setActive(next);
    buttons.current[next]?.focus();
  }

  return (
    <div
      role="toolbar"
      aria-label="Formatting"
      aria-controls={controls}
      onKeyDown={onKeyDown}
      className="flex flex-wrap gap-0.5 border-b border-border bg-sunk p-1.5"
    >
      {TOOLS.map((tool, index) => (
        <button
          key={tool.action}
          ref={(element) => {
            buttons.current[index] = element;
          }}
          type="button"
          tabIndex={index === active ? 0 : -1}
          aria-label={tool.action === "image" && busy ? "Uploading image…" : tool.label}
          aria-keyshortcuts={
            tool.shortcut ? `Control+${tool.shortcut} Meta+${tool.shortcut}` : undefined
          }
          title={tool.shortcut ? `${tool.label} (Ctrl/⌘+${tool.shortcut})` : tool.label}
          onFocus={() => setActive(index)}
          // Keep the textarea's selection: the button acts on it.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onAction(tool.action)}
          className="h-11 min-w-11 cursor-pointer rounded-lg border-0 bg-transparent px-2.5 font-mono text-sm font-medium text-text hover:bg-surface"
        >
          {tool.action === "image" && busy ? "image…" : tool.text}
        </button>
      ))}
    </div>
  );
}
