export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-4 px-4 py-24 sm:px-6">
      <h1 className="text-4xl font-semibold tracking-tight">needcode</h1>
      <p className="text-lg">
        An open-source community for system design and DSA articles. The site is being built in the
        open.
      </p>
      <p>
        <a
          className="underline underline-offset-4"
          href="https://github.com/extinctsion/needcodein"
        >
          Follow along on GitHub
        </a>
      </p>
    </main>
  );
}
