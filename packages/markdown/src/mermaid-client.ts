// Browser only: draws the Mermaid diagrams that `renderMarkdown()` marked with `data-mermaid`.
// Mermaid itself is an optional peer dependency, loaded only when a page has a diagram.

export type MermaidTheme = "light" | "dark";

type MermaidApi = typeof import("mermaid").default;
let mermaid: Promise<MermaidApi> | undefined;
let counter = 0;

function loadMermaid(): Promise<MermaidApi> {
  mermaid ??= import("mermaid").then((module) => module.default);
  return mermaid;
}

/**
 * Draws every `[data-mermaid]` block inside `root`. Call it after the article HTML is in the DOM,
 * and again with the new theme when the reader switches theme.
 *
 * Mermaid runs with `securityLevel: "strict"`: no HTML labels, no click handlers, and its SVG is
 * sanitized with DOMPurify before we insert it. A diagram that fails to parse keeps showing its
 * source, with `data-mermaid-error` set so it can be styled.
 */
export async function renderMermaidDiagrams(
  root: ParentNode,
  theme: MermaidTheme = "light",
): Promise<void> {
  const blocks = Array.from(root.querySelectorAll<HTMLElement>("[data-mermaid]"));
  if (blocks.length === 0) return;

  const api = await loadMermaid();
  api.initialize({
    startOnLoad: false,
    securityLevel: "strict",
    theme: theme === "dark" ? "dark" : "neutral",
    fontFamily: "Inter, system-ui, sans-serif",
  });

  for (const block of blocks) {
    // The source is kept on the element, so a theme change can draw it again.
    const source = block.dataset.mermaidSource ?? block.querySelector("code")?.textContent ?? "";
    block.dataset.mermaidSource = source;
    try {
      const { svg } = await api.render(`mermaid-${++counter}`, source);
      block.innerHTML = svg;
      block.removeAttribute("data-mermaid-error");
    } catch {
      const pre = document.createElement("pre");
      pre.className = "mermaid-source";
      const code = document.createElement("code");
      code.textContent = source;
      pre.append(code);
      block.replaceChildren(pre);
      block.setAttribute("data-mermaid-error", "");
    }
  }
}
