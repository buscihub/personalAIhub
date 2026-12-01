import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { localSupabaseStatus } from "./tests/helpers/local-supabase";

const status = localSupabaseStatus();

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    environment: "node",
    // One shared local database: one test file at a time.
    fileParallelism: false,
    include: ["tests/db/**/*.test.ts", "tests/rls/**/*.test.ts"],
    // Always the local stack: these tests create users and must never hit the cloud project.
    env: {
      NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
      SUPABASE_SECRET_KEY: status.SECRET_KEY,
      // Local mail catcher: the auth tests read the password-reset email from its API.
      MAILPIT_URL: status.MAILPIT_URL,
    },
  },
});
