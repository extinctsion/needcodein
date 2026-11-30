// Packs @needcode/db exactly as it would be published and checks the tarball:
// the right files, no install scripts, valid ESM that imports, and types that resolve.
// Used by CI and the release workflow. Never touches a database.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
// Inside the package, so the extracted copy resolves @prisma/client and pg from our node_modules.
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
  "prisma/schema.prisma",
  "dist/index.js",
  "dist/index.d.ts",
  "dist/enums.js",
  "dist/enums.d.ts",
  "dist/rules.js",
  "dist/rules.d.ts",
]) {
  if (!files.includes(required)) fail(`missing ${required}`);
}
// Publishing must never ship migrations, seed data, sources or env files.
for (const file of files) {
  if (/^(src|scripts)\/|migrations|seed|\.env|\.test\./.test(file))
    fail(`must not publish ${file}`);
}

// 2. package.json
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8"));
if (pkg.private) fail("package.json is private");
if (pkg.exports?.["."]?.import !== "./dist/index.js") fail("exports do not point at dist/");
for (const hook of ["preinstall", "install", "postinstall"]) {
  if (pkg.scripts?.[hook]) fail(`install hook "${hook}" would run in the consumer`);
}
for (const dep of ["@prisma/client", "@prisma/adapter-pg", "pg"]) {
  if (!pkg.dependencies?.[dep]) fail(`missing dependency ${dep}`);
}

// 3. Runtime: the bundles load in plain Node ESM and export the public API.
const index = await import(pathToFileURL(join(pkgDir, "dist/index.js")).href);
for (const name of [
  "createPrismaClient",
  "getDb",
  "featureArticle",
  "FeatureArticleError",
  "FEATURED_AUTHOR_BADGE",
  "readingMinutes",
  "consumeRateLimit",
  "pruneRateLimits",
  "PrismaClient",
  "Prisma",
  "Role",
  "ArticleStatus",
]) {
  if (!(name in index)) fail(`dist/index.js does not export ${name}`);
}
if (index.readingMinutes("hello") !== 1) fail("readingMinutes() is broken in the bundle");
const enums = await import(pathToFileURL(join(pkgDir, "dist/enums.js")).href);
if (enums.Role?.ADMIN !== "ADMIN") fail("dist/enums.js does not export Role");
const rules = await import(pathToFileURL(join(pkgDir, "dist/rules.js")).href);
if (!rules.RESERVED_SLUGS?.has("api")) fail("dist/rules.js does not export RESERVED_SLUGS");

// 4. Types: a consumer using the published entry points typechecks.
writeFileSync(
  join(work, "consumer.ts"),
  `import { featureArticle, getDb, type User, Role } from "@needcode/db";
import { ArticleStatus } from "@needcode/db/enums";
const role: Role = Role.ADMIN;
const status: ArticleStatus = ArticleStatus.PUBLISHED;
export async function demo(user: User) {
  const db = getDb();
  const topic = await db.topic.findFirst({ select: { id: true } });
  if (topic) await featureArticle(db, { topicId: topic.id, articleId: "x", actorId: user.id });
  return [role, status, user.username];
}
`,
);
// Resolve "@needcode/db" through node_modules and package.json exports, like a real consumer.
mkdirSync(join(work, "node_modules/@needcode"), { recursive: true });
symlinkSync(pkgDir, join(work, "node_modules/@needcode/db"), "dir");
writeFileSync(
  join(work, "tsconfig.json"),
  JSON.stringify({
    compilerOptions: {
      target: "ES2022",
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
  console.error(`\n@needcode/db package check failed:\n- ${errors.join("\n- ")}`);
  process.exit(1);
}
console.log(`${pkg.name} ${pkg.version}: package check passed (${files.length} files).`);
