import { defineConfig, devices } from "@playwright/test";
import { localSupabaseStatus } from "./tests/helpers/local-supabase";

// End-to-end tests of the auth flows (task 0.5): a real browser against `next dev` and the LOCAL
// Supabase stack (Docker + `supabase start`). Not part of `npm run check`.
// The Supabase variables are passed to `next dev` explicitly (they win over .env.local), so the
// app under test always talks to the same local stack the test helpers use. Same for the Notion
// addresses: invented ones, whatever .env.local has.
const status = localSupabaseStatus();
const port = Number(process.env.E2E_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: "tests/e2e",
  // One test user per test, but one dev server and one local Auth: keep it simple and serial.
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: {
    baseURL,
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npx next dev --port ${port}`,
    url: `${baseURL}/login`,
    // A server already on this port could point anywhere: never reuse it.
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
      NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
      NOTION_TRAINING_URL: "https://example.invalid/allenamento",
      NOTION_NUTRITION_URL: "https://example.invalid/alimentazione",
    },
  },
});
