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
        statements: 57,
        branches: 49,
        functions: 57,
        lines: 57,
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
