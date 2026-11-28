import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthRetryableFetchError } from "@supabase/supabase-js";
import {
  UNVERIFIED_TOTP,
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

const { getSession, requireAal2, requireUser } =
  await import("@/lib/core/session");
const { connection } = await import("next/server");

const validClaims = {
  sub: "11111111-1111-1111-1111-111111111111",
  email: "me@example.com",
  aal: "aal1",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("requireUser", () => {
  it("redirects to /login without a session", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(await redirectTarget(() => requireUser())).toBe("/login");
  });

  it("redirects to /login when the JWT does not verify", async () => {
    auth.getClaims.mockResolvedValue({
      data: null,
      error: new Error("invalid JWT"),
    });
    expect(await redirectTarget(() => requireUser())).toBe("/login");
  });

  it("returns the user of a valid session", async () => {
    auth.getClaims.mockResolvedValue({
      data: { claims: validClaims },
      error: null,
    });
    await expect(requireUser()).resolves.toEqual({
      id: validClaims.sub,
      email: "me@example.com",
      aal: "aal1",
    });
  });
});

describe("getSession", () => {
  it("reports aal2 only when the verified claims say so", async () => {
    auth.getClaims.mockResolvedValue({
      data: { claims: { ...validClaims, aal: "aal2" } },
      error: null,
    });
    expect((await getSession())?.aal).toBe("aal2");

    auth.getClaims.mockResolvedValue({
      data: { claims: { ...validClaims, aal: "something-else" } },
      error: null,
    });
    expect((await getSession())?.aal).toBe("aal1");
  });

  it("waits for the request before reading the session (never prerendered)", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    await getSession();
    expect(connection).toHaveBeenCalledOnce();
    expect(vi.mocked(connection).mock.invocationCallOrder[0]).toBeLessThan(
      auth.getClaims.mock.invocationCallOrder[0],
    );
  });

  it("returns null without a session", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    await expect(getSession()).resolves.toBeNull();
  });
});

describe("requireAal2", () => {
  it("redirects to /login without a user", async () => {
    auth.getClaims.mockResolvedValue({ data: null, error: null });
    expect(await redirectTarget(() => requireAal2())).toBe("/login");
    expect(auth.mfa.listFactors).not.toHaveBeenCalled();
  });

  it("sends aal1 without a verified factor to the enrollment", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([UNVERIFIED_TOTP]));
    expect(await redirectTarget(() => requireAal2())).toBe("/mfa/enroll");
  });

  it("sends aal1 with a verified factor to the code verification", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    expect(await redirectTarget(() => requireAal2())).toBe("/mfa/verify");
  });

  it("returns the user of an aal2 session without asking for the factors", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal2"));
    await expect(requireAal2()).resolves.toMatchObject({ aal: "aal2" });
    expect(auth.mfa.listFactors).not.toHaveBeenCalled();
  });

  it("brings the user back to the protected page after the code", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    expect(await redirectTarget(() => requireAal2("/reset-password/new"))).toBe(
      "/mfa/verify?next=%2Freset-password%2Fnew",
    );
  });

  it("never lets aal1 through when the factors cannot be read", async () => {
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue({
      data: null,
      error: new AuthRetryableFetchError("fetch failed", 0),
    });
    expect(await redirectTarget(() => requireAal2())).toBe("/mfa/verify");
  });

  it("decides on the verified claims, not on the cookie's assurance level", async () => {
    // The cookie-based helper would say aal2: it must not be consulted.
    auth.mfa.getAuthenticatorAssuranceLevel.mockResolvedValue({
      data: { currentLevel: "aal2", nextLevel: "aal2" },
      error: null,
    });
    auth.getClaims.mockResolvedValue(claimsAnswer("aal1"));
    auth.mfa.listFactors.mockResolvedValue(factorsAnswer([VERIFIED_TOTP]));
    expect(await redirectTarget(() => requireAal2())).toBe("/mfa/verify");
    expect(auth.mfa.getAuthenticatorAssuranceLevel).not.toHaveBeenCalled();
  });
});
