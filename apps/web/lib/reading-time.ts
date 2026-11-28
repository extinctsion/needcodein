const WORDS_PER_MINUTE = 230;

/**
 * Estimated reading time in whole minutes for a Markdown body.
 * Fenced code blocks count at half weight, since readers skim them.
 * Always returns at least 1.
 */
export function readingMinutes(markdown: string): number {
  const codeBlocks = markdown.match(/```[\s\S]*?```/g) ?? [];
  const prose = markdown.replace(/```[\s\S]*?```/g, " ");

  const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;
  const words = countWords(prose) + codeBlocks.reduce((sum, b) => sum + countWords(b) / 2, 0);

  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
}
