import {
  AuthApiError,
  AuthPKCECodeVerifierMissingError,
} from "@supabase/supabase-js";
import { NextRequest } from "next/server";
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

const { GET } = await import("@/app/auth/confirm/route");
const { INVALID_LINK_PATH } = await import("@/lib/core/routes");

function confirm(query: string) {
  return GET(new NextRequest(`http://localhost:3000/auth/confirm?${query}`));
}

const VERIFIED_RECOVERY = {
  data: { session: {}, user: {}, redirectType: "recovery" },
  error: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  auth.exchangeCodeForSession.mockResolvedValue(VERIFIED_RECOVERY);
  auth.signOut.mockResolvedValue({ error: null });
});

describe("/auth/confirm", () => {
  it.each([
    "",
    "code=",
    "error=access_denied&error_code=otp_expired",
    "error=access_denied&code=abc",
    "error_code=otp_expired&code=abc",
    // The old token_hash link is not accepted any more.
    "token_hash=abc&type=recovery&next=/reset-password/new",
  ])("rejects %j without exchanging anything", async (query) => {
    expect(await redirectTarget(() => confirm(query))).toBe(INVALID_LINK_PATH);
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it.each([
    ["missing verifier", new AuthPKCECodeVerifierMissingError()],
    [
      "used or unknown code",
      new AuthApiError("x", 404, "flow_state_not_found"),
    ],
    ["wrong verifier", new AuthApiError("x", 400, "bad_code_verifier")],
  ])("rejects a failed exchange: %s", async (_name, error) => {
    auth.exchangeCodeForSession.mockResolvedValue({
      data: { session: null, user: null, redirectType: null },
      error,
    });
    expect(await redirectTarget(() => confirm("code=secret-code"))).toBe(
      INVALID_LINK_PATH,
    );
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain(
      "secret-code",
    );
  });

  it.each([null, undefined, "signup"])(
    "accepts only a recovery: redirectType %s closes the session again",
    async (redirectType) => {
      auth.exchangeCodeForSession.mockResolvedValue({
        data: { session: {}, user: {}, redirectType },
        error: null,
      });
      expect(await redirectTarget(() => confirm("code=abc"))).toBe(
        INVALID_LINK_PATH,
      );
      expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
    },
  );

  it("exchanges the code and goes to the new password", async () => {
    expect(await redirectTarget(() => confirm("code=abc"))).toBe(
      "/reset-password/new",
    );
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it.each([
    "/inbox",
    "//evil.example",
    "/.//evil.example",
    "/%2e//evil.example",
  ])("ignores any next in the link (no open redirect): %s", async (next) => {
    expect(
      await redirectTarget(() =>
        confirm(`code=abc&next=${encodeURIComponent(next)}`),
      ),
    ).toBe("/reset-password/new");
  });
});
