/** Shown while the session and the editor's options load. */
export function EditorLoading() {
  return (
    <main className="mx-auto w-full max-w-page flex-1 px-4 py-12 sm:px-6">
      <p className="text-muted" role="status">
        Loading the editor…
      </p>
    </main>
  );
}
