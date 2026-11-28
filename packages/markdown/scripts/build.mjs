// Builds the publishable package into dist/ (see docs/markdown.md).
// JavaScript: esbuild compiles src/ to ESM, leaving every dependency external so the consumer
// installs the exact versions pinned in package.json. Types: tsc emits .d.ts files.
import { execFileSync } from "node:child_process";
import { readFileSync, rmSync } from "node:fs";
import { build } from "esbuild";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const external = [
  ...Object.keys(pkg.dependencies ?? {}),
  ...Object.keys(pkg.peerDependencies ?? {}),
].flatMap((name) => [name, `${name}/*`]);

rmSync("dist", { recursive: true, force: true });

await build({
  entryPoints: { index: "src/index.ts", "mermaid-client": "src/mermaid-client.ts" },
  outdir: "dist",
  bundle: true,
  splitting: true,
  format: "esm",
  // Neutral: `index` runs in Node, `mermaid-client` in the browser. Neither uses Node built-ins.
  platform: "neutral",
  target: "es2022",
  external,
  sourcemap: true,
  logLevel: "warning",
});

execFileSync("tsc", ["-p", "tsconfig.build.json"], { stdio: "inherit" });
