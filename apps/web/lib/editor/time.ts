/** "just now", "1 min ago", "5 min ago", "2 h ago", then a date: for the editor's save status. */
export function formatSavedAgo(savedAt: Date, now: number): string {
  const seconds = Math.max(0, Math.round((now - savedAt.getTime()) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `on ${savedAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`;
}
