import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import type { Database } from "@/lib/db/database.types";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} (set by vitest.db.config.ts)`);
  return value;
}

function publishableClient() {
  return createClient<Database>(
    requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

function adminClient() {
  return createClient<Database>(
    requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requiredEnv("SUPABASE_SECRET_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

// Deletes every local user with this email (leftovers of an interrupted run included).
async function deleteUsersByEmail(email: string) {
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  for (const user of data.users.filter((u) => u.email === email)) {
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) throw deleteError;
  }
}

describe("local Supabase", () => {
  it("answers the publishable-key client", async () => {
    const supabase = publishableClient();

    // An unknown user: Auth must reply with a proper error, not a network failure.
    const { data, error } = await supabase.auth.signInWithPassword({
      email: "nobody@example.com",
      password: "not-a-real-password",
    });

    expect(data.session).toBeNull();
    expect(error?.code).toBe("invalid_credentials");
  });

  it("refuses public sign-up (enable_signup = false)", async () => {
    const supabase = publishableClient();

    const { data, error } = await supabase.auth.signUp({
      email: "signup-test@example.invalid",
      password: "Signup-test-password-1",
    });

    expect(data.user).toBeNull();
    expect(error?.code).toBe("signup_disabled");
  });

  // Guards config.toml: sign-ups are closed by [auth] enable_signup, while the email provider
  // ([auth.email] enabled) stays on, so the single account can still log in with a password.
  it("lets an admin-created user sign in with a password", async () => {
    const email = "signin-test@example.invalid";
    // Random per run, and strong enough for minimum_password_length / password_requirements.
    const password = `Aa1!${randomBytes(16).toString("hex")}`;
    await deleteUsersByEmail(email);

    try {
      const { error: createError } = await adminClient().auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });
      expect(createError).toBeNull();

      const { data, error } = await publishableClient().auth.signInWithPassword(
        {
          email,
          password,
        },
      );

      expect(error).toBeNull();
      expect(data.session).not.toBeNull();
      expect(data.user?.email).toBe(email);
    } finally {
      await deleteUsersByEmail(email);
    }
  });
});
