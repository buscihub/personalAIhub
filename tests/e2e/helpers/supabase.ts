import { localSupabaseStatus } from "@/tests/helpers/local-supabase";
import {
  adminClient,
  enrollTotp,
  publishableClient,
  signedInClient,
  type TestUser,
} from "@/tests/helpers/users";

// E2E-only helpers (factors, Mailpit); users and sessions come from tests/helpers/users.ts.
export {
  createTestUser,
  deleteUsersByEmail,
  strongPassword,
  type TestUser,
} from "@/tests/helpers/users";

const status = localSupabaseStatus();

// Registers and verifies a TOTP factor outside the browser; returns its base32 secret.
export async function enrollVerifiedTotp(user: TestUser): Promise<string> {
  return (await enrollTotp(user)).secret;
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

// Rows of a test's own user, written directly (the pages under test are not the setup).
export async function seedArea(user: TestUser, name: string, color: string) {
  const { data, error } = await adminClient()
    .from("areas")
    .insert({ user_id: user.id, name, emoji: "📚", color })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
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
