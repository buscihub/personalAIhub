import { vi } from "vitest";

// next/navigation's redirect() throws to stop rendering; the fake does the same, so code after
// a redirect never runs in tests either.
export class RedirectCalled extends Error {
  constructor(readonly url: string) {
    super(`redirect(${url})`);
  }
}

export function fakeRedirect(url: string): never {
  throw new RedirectCalled(url);
}

// Captures the redirect target of an async call, or fails if it did not redirect.
export async function redirectTarget(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    if (error instanceof RedirectCalled) return error.url;
    throw error;
  }
  throw new Error("expected a redirect");
}

// Minimal fake of the Supabase auth client: every method is a vi.fn() set per test.
export function fakeSupabaseAuth() {
  return {
    getClaims: vi.fn(),
    signInWithPassword: vi.fn(),
    signOut: vi.fn(),
    resetPasswordForEmail: vi.fn(),
    exchangeCodeForSession: vi.fn(),
    updateUser: vi.fn(),
    mfa: {
      listFactors: vi.fn(),
      enroll: vi.fn(),
      unenroll: vi.fn(),
      challengeAndVerify: vi.fn(),
      getAuthenticatorAssuranceLevel: vi.fn(),
    },
  };
}

export type FakeFactor = {
  id: string;
  factor_type: "totp" | "phone";
  status: "verified" | "unverified";
};

// listFactors() answer with these factors, shaped like auth-js (all + verified ones by type).
export function factorsAnswer(factors: FakeFactor[]) {
  const verified = factors.filter((factor) => factor.status === "verified");
  return {
    data: {
      all: factors,
      totp: verified.filter((factor) => factor.factor_type === "totp"),
      phone: verified.filter((factor) => factor.factor_type === "phone"),
      webauthn: [],
    },
    error: null,
  };
}

export const VERIFIED_TOTP: FakeFactor = {
  id: "factor-verified",
  factor_type: "totp",
  status: "verified",
};
export const UNVERIFIED_TOTP: FakeFactor = {
  id: "factor-unverified",
  factor_type: "totp",
  status: "unverified",
};

// getClaims() answer for a verified session at the given level.
export function claimsAnswer(aal: "aal1" | "aal2") {
  return {
    data: {
      claims: {
        sub: "11111111-1111-1111-1111-111111111111",
        email: "me@example.com",
        aal,
      },
    },
    error: null,
  };
}
