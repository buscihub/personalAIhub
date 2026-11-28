import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
    // Tests that need Docker and the local Supabase stay out of `npm run check`:
    // tests/db and tests/rls run with `npm run test:db`, tests/e2e with Playwright.
    exclude: [
      "node_modules/**",
      ".next/**",
      "tests/db/**",
      "tests/rls/**",
      "tests/e2e/**",
    ],
  },
});
