import { defaultSchema, type Options as SanitizeSchema } from "rehype-sanitize";

/**
 * What survives from the writer's Markdown and inline HTML. Starts from GitHub's allowlist
 * (`defaultSchema`) and tightens it:
 *
 * - no `<script>`, `<style>`, `<iframe>`, `<object>`, `<form>` or other active content;
 * - no event handlers (`on*`), no `style`, no `class` except `language-*` on code;
 * - links: `http`, `https` and `mailto` only (so no `javascript:`/`data:`); images: `https` only;
 * - writer-supplied `id`/`name` values get a `user-content-` prefix, so they can't clobber the page.
 *
 * Everything this package adds itself (heading ids, callouts, highlighting, Mermaid markers)
 * is added *after* sanitizing, from trusted code, so it never needs to be allowed here.
 */
export const sanitizeSchema: SanitizeSchema = {
  ...defaultSchema,
  // Raw HTML a writer might reasonably use, on top of what Markdown produces.
  tagNames: [...(defaultSchema.tagNames ?? []).filter((tag) => tag !== "input"), "mark", "input"],
  attributes: {
    ...defaultSchema.attributes,
    // Allowed on every element. `defaultSchema` allows a long list (align, width...); keep the
    // ones Markdown and accessible HTML need.
    "*": [
      "ariaDescribedBy",
      "ariaHidden",
      "ariaLabel",
      "ariaLabelledBy",
      "dir",
      "id",
      "lang",
      "title",
    ],
    a: ["href", "dataFootnoteBackref", "dataFootnoteRef"],
    code: [["className", /^language-[\w+#.-]+$/]],
    img: ["src", "alt", "title", "width", "height"],
    // GitHub task lists: read-only checkboxes.
    input: [["type", "checkbox"], ["disabled", true], "checked"],
    li: [["className", "task-list-item"]],
    ul: [["className", "contains-task-list"]],
    ol: ["start", ["className", "contains-task-list"]],
    section: [["dataFootnotes"], ["className", "footnotes"]],
    h2: [["className", "sr-only"]],
    td: [["align", "left", "center", "right"]],
    th: [["align", "left", "center", "right"]],
    details: ["open"],
  },
  protocols: {
    href: ["http", "https", "mailto"],
    src: ["https"],
    cite: ["http", "https"],
  },
  // Dropped with their contents, not unwrapped.
  strip: [
    "script",
    "style",
    "iframe",
    "object",
    "embed",
    "noscript",
    "template",
    "textarea",
    "select",
    "button",
    "svg",
    "math",
  ],
  required: { input: { type: "checkbox", disabled: true } },
};
