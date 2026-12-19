import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Links come from @/components/ui/next-link, which shows the loading bar while a page loads.
  {
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "next/link",
              importNames: ["default"],
              message:
                "Import Link from @/components/ui/next-link so slow navigations show the loading bar.",
            },
          ],
        },
      ],
    },
  },
  { files: ["components/ui/next-link.tsx"], rules: { "no-restricted-imports": "off" } },
  // Turns off formatting rules that conflict with Prettier. Keep last.
  prettier,
  // .netlify: output of `netlify build` (see docs/deployment.md).
  globalIgnores([".next/**", ".netlify/**", "out/**", "build/**", "coverage/**", "next-env.d.ts"]),
]);

export default eslintConfig;
