"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { THEME_CHANGE_EVENT } from "@/lib/theme";

/** The theme actually showing: `data-theme` on <html>, else the system setting. */
function resolvedTheme(): "light" | "dark" {
  const forced = document.documentElement.getAttribute("data-theme");
  if (forced === "light" || forced === "dark") return forced;
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

/**
 * Draws the Mermaid diagrams in `children` (a `.markdown-body`), and draws them again when the
 * theme changes or the body is replaced (the editor preview re-rendering). Mermaid is large, so
 * it is only downloaded here. `children` stays server-rendered: the HTML isn't sent twice.
 */
export function MermaidScope({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scope = ref.current;
    const body = scope?.firstElementChild;
    if (!scope || !body) return;
    let cancelled = false;

    const draw = async () => {
      const { renderMermaidDiagrams } = await import("@needcode/markdown/mermaid");
      if (!cancelled) await renderMermaidDiagrams(body, resolvedTheme());
    };
    void draw();

    // React swaps the body's direct children when `html` changes. Mermaid only edits deeper
    // nodes, so watching direct children doesn't fire on our own drawing.
    const observer = new MutationObserver(() => void draw());
    observer.observe(body, { childList: true });
    const media = matchMedia("(prefers-color-scheme: dark)");
    window.addEventListener(THEME_CHANGE_EVENT, draw);
    media.addEventListener("change", draw);
    return () => {
      cancelled = true;
      observer.disconnect();
      window.removeEventListener(THEME_CHANGE_EVENT, draw);
      media.removeEventListener("change", draw);
    };
  }, []);

  return (
    <div ref={ref} className="contents">
      {children}
    </div>
  );
}
