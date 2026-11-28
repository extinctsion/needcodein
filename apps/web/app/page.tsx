import { AwardIcon } from "@/components/icons";
import { BadgePill, ButtonLink, Card, Link } from "@/components/ui";
import { GITHUB_URL } from "@/lib/routes";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-page flex-1 flex-col px-4 py-12 sm:px-6 sm:py-20">
      <Card size="lg" padded={false} className="max-w-3xl">
        <div className="flex flex-col gap-4 p-6 sm:p-8">
          <BadgePill icon={<AwardIcon size={14} />}>Being built in the open</BadgePill>
          <h1 className="text-4xl leading-tight tracking-[-0.01em] sm:text-[46px]">needcode</h1>
          <p className="text-lg leading-relaxed text-muted">
            An open-source community for system design and DSA articles. Read one curated article
            per topic, follow learning tracks, and write your own approach.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-2">
            <ButtonLink href={GITHUB_URL}>Follow along on GitHub</ButtonLink>
            <Link href={`${GITHUB_URL}/issues/49`}>See the roadmap</Link>
          </div>
        </div>
      </Card>
    </main>
  );
}
