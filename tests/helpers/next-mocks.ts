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
    verifyOtp: vi.fn(),
    updateUser: vi.fn(),
  };
}
