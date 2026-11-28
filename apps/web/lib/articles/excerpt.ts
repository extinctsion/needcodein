/**
 * A plain-text summary of an article for meta descriptions and link previews: the first
 * paragraph of prose (skipping headings, code, diagrams, images, tables, lists and quotes),
 * Markdown removed, cut at a word to at most `max` characters.
 */
export function excerpt(markdown: string, max = 160): string {
  const blocks = markdown
    .replace(/\r\n?/g, "\n")
    .replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, "") // fenced code and diagrams
    .split(/\n\s*\n/);
  const paragraph = blocks.find((block) => {
    const text = block.trim();
    return text !== "" && !/^(#|>|\||[-*+] |\d+\. |!\[|<)/.test(text);
  });
  if (!paragraph) return "";
  const text = paragraph
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "") // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links keep their text
    .replace(/`([^`]*)`/g, "$1")
    .replace(/(\*\*|__|\*|_|~~)(.+?)\1/g, "$2")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,.;:–—-]+$/, "")}…`;
}
