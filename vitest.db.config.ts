import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Keys of `supabase status -o json` that the db tests need (names as printed by CLI 3.x).
const REQUIRED_KEYS = [
  "API_URL",
  "PUBLISHABLE_KEY",
  "SECRET_KEY",
  "MAILPIT_URL",
] as const;
type LocalStatus = Record<(typeof REQUIRED_KEYS)[number], string>;

function supabaseCliVersion(): string {
  try {
    return execFileSync("supabase", ["--version"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}

// Reads the local stack credentials from the CLI. Never prints values: they are keys.
function localSupabaseStatus(): LocalStatus {
  let output: string;
  try {
    output = execFileSync("supabase", ["status", "-o", "json"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    throw new Error(
      "Local Supabase is not running: start Docker and run `supabase start`.",
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(output);
  } catch {
    throw new Error(
      `\`supabase status -o json\` did not print valid JSON (Supabase CLI ${supabaseCliVersion()}).`,
    );
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error(
      `\`supabase status -o json\` did not print a JSON object (Supabase CLI ${supabaseCliVersion()}).`,
    );
  }

  const values = parsed as Record<string, unknown>;
  for (const key of REQUIRED_KEYS) {
    const value = values[key];
    if (typeof value !== "string" || value === "") {
      throw new Error(
        `\`supabase status -o json\` has no ${key}. Supabase CLI ${supabaseCliVersion()}: ` +
          "a different CLI version may have renamed or removed this key.",
      );
    }
  }

  const status = values as LocalStatus;
  // These tests create users: refuse anything that is not the local stack.
  const { hostname } = new URL(status.API_URL);
  if (hostname !== "127.0.0.1" && hostname !== "localhost") {
    throw new Error(
      `API_URL points to ${hostname}, not the local stack: db tests run only locally.`,
    );
  }
  return status;
}

const status = localSupabaseStatus();

export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
  test: {
    environment: "node",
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
