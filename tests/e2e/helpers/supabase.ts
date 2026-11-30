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

async function mailpit(path: string, method = "GET") {
  const response = await fetch(`${status.MAILPIT_URL}${path}`, { method });
  if (!response.ok) throw new Error(`Mailpit ${path}: ${response.status}`);
  return response;
}

const inboxOf = (user: TestUser) =>
  `/api/v1/search?query=${encodeURIComponent(`to:"${user.email}"`)}`;

export async function clearInbox(user: TestUser): Promise<void> {
  await mailpit(inboxOf(user), "DELETE");
}

// The link of the recovery email, as Mailpit received it.
export async function recoveryLink(user: TestUser): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt++) {
    const { messages } = (await (await mailpit(inboxOf(user))).json()) as {
      messages: { ID: string }[];
    };
    if (messages.length > 0) {
      const { HTML } = (await (
        await mailpit(`/api/v1/message/${messages[0].ID}`)
      ).json()) as { HTML: string };
      const href = /href="([^"]+)"/.exec(HTML)?.[1];
      if (!href) throw new Error("no link in the recovery email");
      return href.replaceAll("&amp;", "&");
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`no email for ${user.email} in Mailpit`);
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
