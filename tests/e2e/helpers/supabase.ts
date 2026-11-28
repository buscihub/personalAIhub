import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/db/database.types";
import { localSupabaseStatus } from "@/tests/helpers/local-supabase";
import { totpCode } from "./totp";

// Test users on the LOCAL stack only (localSupabaseStatus refuses anything else). The secret
// key is read from the CLI at run time, never stored or printed.

const status = localSupabaseStatus();
const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

function adminClient() {
  return createClient<Database>(status.API_URL, status.SECRET_KEY, noSession);
}

export function publishableClient() {
  return createClient<Database>(
    status.API_URL,
    status.PUBLISHABLE_KEY,
    noSession,
  );
}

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

async function signedInClient(user: TestUser) {
  const supabase = publishableClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: user.password,
  });
  if (error) throw error;
  return supabase;
}

// Registers and verifies a TOTP factor outside the browser; returns its base32 secret.
export async function enrollVerifiedTotp(user: TestUser): Promise<string> {
  const supabase = await signedInClient(user);
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
  });
  if (error) throw error;
  const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
    factorId: data.id,
    code: totpCode(data.totp.secret),
  });
  if (verifyError) throw verifyError;
  return data.totp.secret;
}

// Leaves an unverified factor behind, as an enrollment interrupted before the code would.
export async function leaveUnverifiedFactor(user: TestUser): Promise<string> {
  const supabase = await signedInClient(user);
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Hub personale",
  });
  if (error) throw error;
  return data.id;
}

export async function factorsOf(user: TestUser) {
  const { data, error } = await adminClient().auth.admin.mfa.listFactors({
    userId: user.id,
  });
  if (error) throw error;
  return data.factors.map(({ id, status }) => ({ id, status }));
}

// The token_hash of a recovery email, without sending one (the link in the email points to
// the site_url port, not to the port of this test server).
export async function recoveryTokenHash(user: TestUser): Promise<string> {
  const { data, error } = await adminClient().auth.admin.generateLink({
    type: "recovery",
    email: user.email,
  });
  if (error) throw error;
  return data.properties.hashed_token;
}

export async function passwordWorks(
  user: TestUser,
  password: string,
): Promise<boolean> {
  const { error } = await publishableClient().auth.signInWithPassword({
    email: user.email,
    password,
  });
  return !error;
}
