import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/database.types";
import { localSupabaseStatus } from "./local-supabase";
import { totpCode } from "./totp";

// Test users and their sessions on the LOCAL stack only (localSupabaseStatus refuses anything
// else). Shared by the E2E tests and by tests/rls. The secret key is read from the CLI at run
// time, never stored or printed.

const status = localSupabaseStatus();
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

export function adminClient() {
  return createClient<Database>(status.API_URL, status.SECRET_KEY, noSession);
}

// No session: the `anon` role.
export function publishableClient() {
  return createClient<Database>(
    status.API_URL,
    status.PUBLISHABLE_KEY,
    noSession,
  );
}

export type DbClient = ReturnType<typeof publishableClient>;

export type TestUser = { id: string; email: string; password: string };

// Random per run, strong enough for the local password rules.
export function strongPassword(): string {
  return `Aa1!${randomBytes(16).toString("hex")}`;
}

export async function deleteUsersByEmail(email: string): Promise<void> {
  const admin = adminClient();
  const { data, error } = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (error) throw error;
  for (const user of data.users.filter((u) => u.email === email)) {
    const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
    if (deleteError) throw deleteError;
  }
}

// A confirmed user created through the admin API (the only way an account is born, D16).
export async function createTestUser(email: string): Promise<TestUser> {
  await deleteUsersByEmail(email);
  const password = strongPassword();
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  return { id: data.user.id, email, password };
}

// Password only: an aal1 session, even for a user with a verified factor.
export async function signedInClient(user: TestUser): Promise<DbClient> {
  const supabase = publishableClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  if (error) throw error;
  return supabase;
}

// Registers and verifies a TOTP factor: the returned client has an aal2 session.
export async function enrollTotp(
  user: TestUser,
): Promise<{ client: DbClient; secret: string }> {
  const client = await signedInClient(user);
  const { data, error } = await client.auth.mfa.enroll({ factorType: "totp" });
  if (error) throw error;
  const { error: verifyError } = await client.auth.mfa.challengeAndVerify({
    factorId: data.id,
    code: totpCode(data.totp.secret),
  });
  if (verifyError) throw verifyError;
  return { client, secret: data.totp.secret };
}
