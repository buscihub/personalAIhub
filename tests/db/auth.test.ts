import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestUser,
  deleteUsersByEmail,
  publishableClient,
  requiredEnv,
  strongPassword,
} from "./helpers";

// Task 0.4 against the local stack: password login and the recovery email of
// supabase/templates/recovery.html (same link as the cloud template), read from Mailpit.

const email = "auth-flow-test@example.invalid";
const password = strongPassword();

type MailpitSearch = { messages: { ID: string }[] };
type MailpitMessage = { HTML: string; Subject: string };

async function mailpit<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${requiredEnv("MAILPIT_URL")}${path}`, init);
  if (!response.ok) throw new Error(`Mailpit ${path}: ${response.status}`);
  return (init?.method === "DELETE" ? undefined : await response.json()) as T;
}

const inboxQuery = `query=${encodeURIComponent(`to:"${email}"`)}`;

async function latestEmailTo(): Promise<MailpitMessage> {
  // Supabase sends asynchronously from the API call's point of view: poll for a few seconds.
  for (let attempt = 0; attempt < 30; attempt++) {
    const { messages } = await mailpit<MailpitSearch>(
      `/api/v1/search?${inboxQuery}`,
    );
    if (messages.length > 0) {
      return mailpit<MailpitMessage>(`/api/v1/message/${messages[0].ID}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(`no email for ${email} in Mailpit`);
}

beforeAll(async () => {
  await createTestUser(email, password);
  await mailpit(`/api/v1/search?${inboxQuery}`, { method: "DELETE" });
});

afterAll(async () => {
  await deleteUsersByEmail(email);
  await mailpit(`/api/v1/search?${inboxQuery}`, { method: "DELETE" });
});

describe("password login", () => {
  it("accepts the right password", async () => {
    const { data, error } = await publishableClient().auth.signInWithPassword({
      email,
      password,
    });
    expect(error).toBeNull();
    expect(data.session?.user.email).toBe(email);
  });

  it("rejects a wrong password with the same code as an unknown email", async () => {
    const supabase = publishableClient();
    const wrongPassword = await supabase.auth.signInWithPassword({
      email,
      password: strongPassword(),
    });
    const unknownEmail = await supabase.auth.signInWithPassword({
      email: "nobody-at-all@example.invalid",
      password,
    });

    expect(wrongPassword.data.session).toBeNull();
    expect(wrongPassword.error?.code).toBe("invalid_credentials");
    expect(unknownEmail.error?.code).toBe(wrongPassword.error?.code);
  });
});

describe("password reset email", () => {
  it("links to /auth/confirm with a token_hash that opens a recovery session", async () => {
    const supabase = publishableClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email);
    expect(error).toBeNull();

    const message = await latestEmailTo();
    const href = /href="([^"]+)"/.exec(message.HTML)?.[1];
    expect(href).toBeDefined();

    const link = new URL(href!.replaceAll("&amp;", "&"));
    expect(link.origin).toBe("http://localhost:3000");
    expect(link.pathname).toBe("/auth/confirm");
    expect(link.searchParams.get("type")).toBe("recovery");
    expect(link.searchParams.get("next")).toBe("/reset-password/new");
    const tokenHash = link.searchParams.get("token_hash");
    expect(tokenHash).toBeTruthy();

    const verified = await supabase.auth.verifyOtp({
      token_hash: tokenHash!,
      type: "recovery",
    });
    expect(verified.error).toBeNull();
    expect(verified.data.session?.user.email).toBe(email);
  });
});
