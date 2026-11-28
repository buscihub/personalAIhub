import { execFileSync } from "node:child_process";

// Credentials of the LOCAL Supabase stack, read from the CLI. Shared by vitest.db.config.ts and
// playwright.config.ts: both create users, so both refuse anything that is not the local stack.

// Keys of `supabase status -o json` that the db tests need (names as printed by CLI 3.x).
const REQUIRED_KEYS = [
  "API_URL",
  "PUBLISHABLE_KEY",
  "SECRET_KEY",
  "MAILPIT_URL",
] as const;
export type LocalStatus = Record<(typeof REQUIRED_KEYS)[number], string>;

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
export function localSupabaseStatus(): LocalStatus {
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
