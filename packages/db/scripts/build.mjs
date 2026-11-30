// Builds the publishable package into dist/ (see docs/db-package.md).
// JavaScript: esbuild bundles src/ and the generated Prisma client, so the output is valid
// Node ESM without file extensions in the source. Types: tsc emits .d.ts files.
// Run `pnpm db:generate` first. Never touches a database.
import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { build } from "esbuild";

rmSync("dist", { recursive: true, force: true });

await build({
  entryPoints: { index: "src/index.ts", enums: "src/enums.ts", rules: "src/rules.ts" },
  outdir: "dist",
  bundle: true,
  splitting: true,
  format: "esm",
  platform: "node",
  target: "node22",
  // Installed by the consumer from our dependencies.
  external: ["@prisma/client", "@prisma/client/*", "@prisma/adapter-pg", "pg"],
  sourcemap: true,
  logLevel: "warning",
});

execFileSync("tsc", ["-p", "tsconfig.build.json"], { stdio: "inherit" });
