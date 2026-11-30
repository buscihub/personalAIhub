import { createServerClient } from "@supabase/ssr";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestUser,
  deleteUsersByEmail,
  publishableClient,
  requiredEnv,
  strongPassword,
} from "./helpers";

// Task 0.4 against the local stack: password login and the recovery email
// (standard link, as in the cloud: ADR-0010), read from Mailpit.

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

// The app's server client (PKCE) with an in-memory cookie jar: one jar = one browser.
function browser() {
  const jar = new Map<string, string>();
  return createServerClient(
    requiredEnv("NEXT_PUBLIC_SUPABASE_URL"),
    requiredEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"),
    {
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: (cookies) => {
          for (const { name, value } of cookies) {
            if (value) jar.set(name, value);
            else jar.delete(name);
          }
        },
      },
    },
  );
}

const confirmUrl = "http://localhost:3100/auth/confirm";

// The links of the recovery emails of this run are single use: each test asks for its own.
async function requestLink(
  supabase: ReturnType<typeof browser>,
  redirectTo: string,
): Promise<URL> {
  await mailpit(`/api/v1/search?${inboxQuery}`, { method: "DELETE" });
  // Local Auth accepts one email per second for each user (max_frequency).
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo,
  });
  expect(error).toBeNull();
  const message = await latestEmailTo();
  const href = /href="([^"]+)"/.exec(message.HTML)?.[1];
  expect(href).toBeDefined();
  return new URL(href!.replaceAll("&amp;", "&"));
}

// Where Supabase redirects when the link is opened.
async function openLink(link: URL): Promise<URL> {
  const response = await fetch(link, { redirect: "manual" });
  return new URL(response.headers.get("location")!);
}

describe("password reset email (standard link + PKCE, ADR-0010)", () => {
  it("is the standard link and its code opens an aal1 recovery session", async () => {
    const supabase = browser();
    const link = await requestLink(supabase, confirmUrl);
    expect(link.pathname).toBe("/auth/v1/verify");
    expect(link.searchParams.get("type")).toBe("recovery");
    expect(link.searchParams.get("token")).toMatch(/^pkce_/);
    expect(link.searchParams.get("redirect_to")).toBe(confirmUrl);

    const target = await openLink(link);
    expect(target.origin + target.pathname).toBe(confirmUrl);
    const code = target.searchParams.get("code")!;
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    expect(error).toBeNull();
    expect(data.session?.user.email).toBe(email);
    expect(data).toMatchObject({ redirectType: "recovery" });
    const claims = await supabase.auth.getClaims();
    expect(claims.data?.claims.aal).toBe("aal1");

    // Used twice: neither the code nor the link works again.
    const again = await supabase.auth.exchangeCodeForSession(code);
    expect(again.error).not.toBeNull();
    const reopened = await openLink(link);
    expect(reopened.searchParams.get("code")).toBeNull();
    expect(reopened.searchParams.get("error_code")).toBe("otp_expired");
  });

  it("is refused in a browser without the verifier, or with another one", async () => {
    const link = await requestLink(browser(), confirmUrl);
    const code = (await openLink(link)).searchParams.get("code")!;

    const without = await browser().auth.exchangeCodeForSession(code);
    expect(without.data.session).toBeNull();
    expect(without.error?.code).toBe("pkce_code_verifier_not_found");

    // Another browser with a verifier of its own, for an address that does not exist.
    const other = browser();
    await other.auth.resetPasswordForEmail("nobody-at-all@example.invalid");
    const wrong = await other.auth.exchangeCodeForSession(code);
    expect(wrong.data.session).toBeNull();
    expect(wrong.error?.code).toBe("bad_code_verifier");
  });

  it("never redirects to an origin outside the allowed ones", async () => {
    const link = await requestLink(
      browser(),
      "https://evil.example/auth/confirm",
    );
    expect(link.searchParams.get("redirect_to")).not.toContain("evil.example");
    expect((await openLink(link)).origin).toBe("http://localhost:3000");
  });
});
