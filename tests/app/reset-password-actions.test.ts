import { AuthApiError } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  VERIFIED_TOTP,
  claimsAnswer,
  factorsAnswer,
  fakeRedirect,
  fakeSupabaseAuth,
  redirectTarget,
} from "@/tests/helpers/next-mocks";

const auth = fakeSupabaseAuth();
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn(fakeRedirect) }));
// connection() needs a real request scope; here it only has to resolve.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => {}),
}));

const { requestReset, setNewPassword } =
  await import("@/app/reset-password/actions");

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

function loggedErrors() {
  return JSON.stringify(vi.mocked(console.error).mock.calls);
}

describe("requestReset", () => {
  it("answers the same way whether or not the address exists", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    const known = await requestReset(
      { sent: false },
      form({ email: "me@example.com" }),
    );
    auth.resetPasswordForEmail.mockResolvedValue({
      data: null,
      error: new Error("user not found"),
    });
    const unknown = await requestReset(
      { sent: false },
      form({ email: "nobody@example.com" }),
    );
    expect(known).toEqual({ sent: true });
    expect(unknown).toEqual(known);
  });

  it("still answers sent on a rate limit, logging it without the email", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({
      data: null,
      error: new AuthApiError(
        "email rate limit exceeded",
        429,
        "over_email_send_rate_limit",
      ),
    });
    const state = await requestReset(
      { sent: false },
      form({ email: "me@example.com" }),
    );
    expect(state).toEqual({ sent: true });
    expect(console.error).toHaveBeenCalled();
    expect(loggedErrors()).toContain("over_email_send_rate_limit");
    expect(loggedErrors()).not.toContain("me@example.com");
  });

  it("does not log anything when the request succeeds", async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: null });
    await requestReset({ sent: false }, form({ email: "me@example.com" }));
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe("setNewPassword", () => {
  it("redirects to /login without the recovery session", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    const target = await redirectTarget(() =>
      setNewPassword(
        { error: null },
        form({ password: "New-password-123!", confirm: "New-password-123!" }),
      ),
    );
    expect(target).toBe("/login");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("sends the aal1 recovery session to the TOTP code first (ADR-0009)", async () => {
    // What /auth/confirm opens: a session that proved only the email address.
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    const target = await redirectTarget(() =>
      setNewPassword(
        { error: null },
        form({ password: "New-password-123!", confirm: "New-password-123!" }),
      ),
    );
    expect(target).toBe("/mfa/verify?next=%2Freset-password%2Fnew");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("changes the password of an aal2 session and goes home", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
    auth.updateUser.mockResolvedValue({ data: { user: {} }, error: null });
    const target = await redirectTarget(() =>
      setNewPassword(
        { error: null },
        form({ password: "New-password-123!", confirm: "New-password-123!" }),
      ),
    );
    expect(target).toBe("/");
    expect(auth.updateUser).toHaveBeenCalledWith({
      password: "New-password-123!",
    });
  });

  it("refuses two different passwords", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
    const state = await setNewPassword(
      { error: null },
      form({ password: "New-password-123!", confirm: "Other-password-123!" }),
    );
    expect(state.error).toMatch(/non coincidono/);
    expect(auth.updateUser).not.toHaveBeenCalled();
  });

  it("explains a refusal for a missing second factor (insufficient_aal)", async () => {
    // Fallback only: the session passed requireAal2() but GoTrue still asks for aal2.
    auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
    auth.updateUser.mockResolvedValue({
      data: { user: null },
      error: new AuthApiError(
        "AAL2 session is required to update email or password when MFA is enabled.",
        401,
        "insufficient_aal",
      ),
    });
    const state = await setNewPassword(
      { error: null },
      form({ password: "New-password-123!", confirm: "New-password-123!" }),
    );
    expect(state.error).toMatch(/secondo fattore/);
    expect(state.error).not.toMatch(/Riprova/);
  });
});
