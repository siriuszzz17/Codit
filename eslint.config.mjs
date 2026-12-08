import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["public/sw.js"],
    languageOptions: {
      globals: {
        self: "readonly",
        caches: "readonly",
        fetch: "readonly",
        Request: "readonly",
        Response: "readonly",
        URL: "readonly",
        clients: "readonly",
        console: "readonly",
      },
    },
  },
  {
    files: ["supabase/functions/**/*.ts"],
    languageOptions: {
      globals: {
        Deno: "readonly",
      },
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/logger.ts"],
    rules: {
      "no-console": "error",
    },
  },
  globalIgnores([
    ".next/**",
    ".claude/**",
    ".agents/**",
    ".github/skills/**",
    "tmp/**",
    "output/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "blob-report/**",
    "src-tauri/**",
    "android/**",
    "installer/**",
    "docs/.obsidian/**",
    "public/wasm/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
