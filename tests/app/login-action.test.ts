import {
  AuthApiError,
  AuthRetryableFetchError,
  AuthUnknownError,
} from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  fakeRedirect,
  fakeSupabaseAuth,
  redirectTarget,
} from "@/tests/helpers/next-mocks";

const auth = fakeSupabaseAuth();
vi.mock("@/lib/db/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));
vi.mock("next/navigation", () => ({ redirect: vi.fn(fakeRedirect) }));

const { login } = await import("@/app/login/actions");
const { INVALID_CREDENTIALS_MESSAGE, UNAVAILABLE_MESSAGE } =
  await import("@/app/login/messages");

function form(email: string, password: string) {
  const data = new FormData();
  data.set("email", email);
  data.set("password", password);
  return data;
}

const invalidCredentials = () => ({
  data: { user: null, session: null },
  error: new AuthApiError(
    "Invalid login credentials",
    400,
    "invalid_credentials",
  ),
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("login server action", () => {
  it("gives the same generic error for a wrong email and a wrong password", async () => {
    auth.signInWithPassword.mockResolvedValue(invalidCredentials());
    const wrongEmail = await login(
      { error: null },
      form("nobody@example.com", "Right-password-1!"),
    );

    auth.signInWithPassword.mockResolvedValue(invalidCredentials());
    const wrongPassword = await login(
      { error: null },
      form("me@example.com", "Wrong-password-1!"),
    );

    expect(wrongEmail).toEqual({ error: INVALID_CREDENTIALS_MESSAGE });
    expect(wrongPassword).toEqual(wrongEmail);
  });

  it("does not reveal an existing but unconfirmed account either", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: new AuthApiError(
        "Email not confirmed",
        400,
        "email_not_confirmed",
      ),
    });
    await expect(
      login({ error: null }, form("me@example.com", "Right-password-1!")),
    ).resolves.toEqual({ error: INVALID_CREDENTIALS_MESSAGE });
  });

  it("rejects empty fields without calling Supabase", async () => {
    await expect(login({ error: null }, form("", ""))).resolves.toEqual({
      error: INVALID_CREDENTIALS_MESSAGE,
    });
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("redirects to the home page on success", async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { user: {}, session: {} },
      error: null,
    });
    const target = await redirectTarget(() =>
      login({ error: null }, form("me@example.com", "Right-password-1!")),
    );
    expect(target).toBe("/");
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "me@example.com",
      password: "Right-password-1!",
    });
  });

  it.each([
    ["a network failure", new AuthRetryableFetchError("fetch failed", 0)],
    ["a 500 answer", new AuthRetryableFetchError("Internal error", 500)],
    ["a 503 answer", new AuthRetryableFetchError("Unavailable", 503)],
    [
      "an unreadable answer (no status)",
      new AuthUnknownError("Unexpected token", new SyntaxError("json")),
    ],
  ])(
    "reports the service as unavailable on %s, logging without credentials",
    async (_label, error) => {
      auth.signInWithPassword.mockResolvedValue({
        data: { user: null, session: null },
        error,
      });
      const state = await login(
        { error: null },
        form("me@example.com", "Secret-password-1!"),
      );
      expect(state).toEqual({ error: UNAVAILABLE_MESSAGE });
      expect(state.error).not.toBe(INVALID_CREDENTIALS_MESSAGE);

      expect(console.error).toHaveBeenCalled();
      const logged = JSON.stringify(vi.mocked(console.error).mock.calls);
      expect(logged).not.toContain("me@example.com");
      expect(logged).not.toContain("Secret-password-1!");
    },
  );
});
