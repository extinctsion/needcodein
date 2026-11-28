// Packs @needcode/markdown exactly as it would be published and checks the tarball: the right
// files, no install scripts, pinned dependencies, ESM that imports, output identical to the
// workspace source, and types that resolve for a consumer. Used by CI and the release workflow.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
// Inside the package, so the extracted copy resolves its dependencies from our node_modules.
const work = join(root, ".pack-check");
const errors = [];
const fail = (message) => errors.push(message);

rmSync(work, { recursive: true, force: true });
mkdirSync(work);

// `pnpm pack` runs prepack (the build) and applies publishConfig, like `pnpm publish`.
execFileSync("pnpm", ["pack", "--pack-destination", work], { cwd: root, stdio: "inherit" });
const tarball = readdirSync(work).find((f) => f.endsWith(".tgz"));
if (!tarball) throw new Error("pnpm pack produced no tarball");
execFileSync("tar", ["-xzf", tarball], { cwd: work });
const pkgDir = join(work, "package");

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [relative(pkgDir, join(dir, e.name))],
  );
}
const files = walk(pkgDir);

// 1. Files
for (const required of [
  "package.json",
  "README.md",
  "CHANGELOG.md",
  "dist/index.js",
  "dist/index.d.ts",
  "dist/mermaid-client.js",
  "dist/mermaid-client.d.ts",
]) {
  if (!files.includes(required)) fail(`missing ${required}`);
}
for (const file of files) {
  if (/^(src|scripts)\/|\.env|\.test\.|__snapshots__/.test(file)) fail(`must not publish ${file}`);
}

// 2. package.json
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
if (pkg.private) fail("package.json is private");
if (pkg.exports?.["."]?.import !== "./dist/index.js") fail("exports do not point at dist/");
if (pkg.exports?.["./mermaid"]?.import !== "./dist/mermaid-client.js") {
  fail("./mermaid export does not point at dist/");
}
for (const hook of ["preinstall", "install", "postinstall"]) {
  if (pkg.scripts?.[hook]) fail(`install hook "${hook}" would run in the consumer`);
}
// Exact versions, so both apps produce byte-identical HTML.
for (const [name, range] of Object.entries(pkg.dependencies ?? {})) {
  if (!/^\d+\.\d+\.\d+$/.test(range)) fail(`dependency ${name} is not pinned (${range})`);
}

// 3. Runtime: the published bundle renders exactly what the workspace source renders.
const sample = [
  "# Title",
  "Text with **bold**, a [link](https://example.com) and <img src=x onerror=alert(1)>.",
  "> [!TIP] Tip\n> Callout.",
  "```ts\nconst x: number = 1;\n```",
  "```mermaid\ngraph LR; A-->B\n```",
  "| a | b |\n|---|---|\n| 1 | 2 |",
].join("\n\n");
const options = { siteOrigin: "https://needcode.in" };
const published = await import(pathToFileURL(join(pkgDir, "dist/index.js")).href);
const out = await published.renderMarkdown(sample, options);
if (out.html.includes("onerror")) fail("published bundle does not sanitize");
if (!out.html.includes("shiki")) fail("published bundle does not highlight code");
if (!out.hasMermaid || out.headings.length !== 1) fail("published bundle output is incomplete");
const expectedFile = join(work, "expected.json");
// The TypeScript source, run through tsx in a separate process, is the reference.
const reference = join(work, "reference.mts");
writeFileSync(
  reference,
  `import { writeFileSync } from "node:fs";
import { renderMarkdown } from ${JSON.stringify(join(root, "src/index.ts"))};
const out = await renderMarkdown(${JSON.stringify(sample)}, ${JSON.stringify(options)});
writeFileSync(${JSON.stringify(expectedFile)}, JSON.stringify(out));
`,
);
execFileSync(join(root, "node_modules/.bin/tsx"), [reference], { stdio: "inherit" });
if (readFileSync(expectedFile, "utf8") !== JSON.stringify(out)) {
  fail("published output differs from the source");
}
const client = await import(pathToFileURL(join(pkgDir, "dist/mermaid-client.js")).href);
if (typeof client.renderMermaidDiagrams !== "function") fail("missing renderMermaidDiagrams");

// 4. Types: a consumer using the published entry points typechecks.
writeFileSync(
  join(work, "consumer.ts"),
  `import { renderMarkdown, type Heading, type RenderedMarkdown } from "@needcode/markdown";
import { renderMermaidDiagrams } from "@needcode/markdown/mermaid";
export async function demo(): Promise<Heading[]> {
  const result: RenderedMarkdown = await renderMarkdown("## Hi", {
    imageOrigins: ["https://media.needcode.in"],
  });
  await renderMermaidDiagrams(document, "dark");
  return result.headings;
}
`,
);
mkdirSync(join(work, "node_modules/@needcode"), { recursive: true });
symlinkSync(pkgDir, join(work, "node_modules/@needcode/markdown"), "dir");
writeFileSync(
  join(work, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: {
      target: "ES2022",
      lib: ["ES2022", "DOM"],
      module: "esnext",
      moduleResolution: "bundler",
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      types: ["node"],
      typeRoots: [join(root, "node_modules/@types")],
    },
    files: ["consumer.ts"],
  }),
);
try {
  execFileSync(join(root, "node_modules/.bin/tsc"), ["-p", work], { stdio: "inherit" });
} catch {
  fail("consumer typecheck failed");
}

rmSync(work, { recursive: true, force: true });
if (errors.length) {
  console.error(`\n@needcode/markdown package check failed:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log(`${pkg.name} ${pkg.version}: package check passed (${files.length} files).`);
