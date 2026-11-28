import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/db/supabase/server";
import { getFactorStatus } from "./auth";
import {
  HOME_PATH,
  LOGIN_PATH,
  MFA_ENROLL_PATH,
  MFA_VERIFY_PATH,
  mfaPathWithNext,
} from "./routes";

export type AuthenticatorAssuranceLevel = "aal1" | "aal2";

export type SessionUser = {
  id: string;
  email: string | null;
  aal: AuthenticatorAssuranceLevel;
};

// The current user, or null. Uses auth.getClaims(), which verifies the JWT signature (and the
// expiry): never auth.getSession(), whose cookie content is not verified on the server.
// Reads cookies: with Cache Components call it inside <Suspense>, a route handler or a server
// action, and never inside "use cache" (ADR-0008).
export async function getSession(): Promise<SessionUser | null> {
  // Request time only: verifying the JWT compares its expiry with the clock, which Cache
  // Components refuses during prerendering (also the per-session prefetch). connection() keeps
  // the session check out of every prerender, so it always runs fresh on the request.
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;

  const { claims } = data;
  return {
    id: claims.sub,
    email: claims.email ?? null,
    aal: claims.aal === "aal2" ? "aal2" : "aal1",
  };
}

// The current user; without one, redirects to /login (redirect() throws, so it never returns).
// Enough only for the second-factor pages (/mfa/*) and their actions: everything else uses
// requireAal2().
export async function requireUser(): Promise<SessionUser> {
  const user = await getSession();
  if (!user) redirect(LOGIN_PATH);
  return user;
}

// The current user with the second factor verified (aal2); the real protection of every page,
// route handler and server action (proxy.ts is only optimistic, §3.4):
// - no user → /login;
// - aal1 with a verified factor → /mfa/verify, then back to `returnTo`;
// - aal1 without verified factors → /mfa/enroll (TOTP is mandatory, D23);
// - aal2 → the user.
// The decision rests on verified data only: `aal` comes from the claims checked by getClaims()
// (JWT signature and expiry), the factors from listFactors(), which asks the Auth server.
// auth.mfa.getAuthenticatorAssuranceLevel() is not used: without an argument it decodes the
// session stored in the cookie without verifying it.
// If the factors cannot be read, the user goes to /mfa/verify: never access by default.
export async function requireAal2(
  returnTo: string = HOME_PATH,
): Promise<SessionUser> {
  const user = await requireUser();
  if (user.aal === "aal2") return user;

  const factors = await getFactorStatus();
  if (factors && !factors.hasVerifiedFactor) {
    redirect(mfaPathWithNext(MFA_ENROLL_PATH, returnTo));
  }
  redirect(mfaPathWithNext(MFA_VERIFY_PATH, returnTo));
}
