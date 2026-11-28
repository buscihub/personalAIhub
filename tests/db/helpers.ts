import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/database.types";

// Helpers for the tests that run against the LOCAL Supabase (values set by vitest.db.config.ts).

export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} (set by vitest.db.config.ts)`);
  return value;
}

export function publishableClient() {
  return createClient<Database>(
    requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

export function adminClient() {
  return createClient<Database>(
    requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requiredEnv("SUPABASE_SECRET_KEY"),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}

// Random per run, and strong enough for minimum_password_length / password_requirements.
export function strongPassword(): string {
  return `Aa1!${randomBytes(16).toString("hex")}`;
}

// Deletes every local user with this email (leftovers of an interrupted run included).
export async function deleteUsersByEmail(email: string) {
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  for (const user of data.users.filter((u) => u.email === email)) {
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) throw deleteError;
  }
}

// Creates a confirmed user through the admin API (the only way an account is born, D16).
export async function createTestUser(email: string, password: string) {
  await deleteUsersByEmail(email);
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  return data.user;
}
