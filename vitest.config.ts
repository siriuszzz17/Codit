import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/unit/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary", "lcov"],
      reportsDirectory: "./coverage",
      include: ["src/lib/**/*.ts", "src/modules/**/*.ts"],
      exclude: [
        "**/*.d.ts",
        "src/lib/supabase/database.types.ts",
        "**/*.test.ts",
      ],
      thresholds: {
        statements: 52,
        branches: 44,
        functions: 52,
        lines: 52,
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "server-only": path.resolve(__dirname, "./tests/mocks/server-only.ts"),
    },
  },
});
