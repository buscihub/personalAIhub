import type { AuthError } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/db/supabase/server";

// Auth operations of the app (rule 2: pages and routes do not call Supabase directly).
// There is deliberately no sign-up: the single account is created from the Supabase dashboard
// (D16, ADR-0002).

export type SignInResult =
  | { ok: true }
  | {
      ok: false;
      reason: "invalid_credentials" | "rate_limited" | "unavailable";
    };

// auth-js turns network failures into AuthRetryableFetchError with status 0, 5xx answers into
// AuthRetryableFetchError with that status, and unreadable answers into AuthUnknownError with
// no status: all of them mean "the auth service did not answer", not "wrong credentials".
function isServiceFailure(error: AuthError): boolean {
  return !error.status || error.status >= 500;
}

// Server-side log of an auth failure. Only the operation and the error's name/status/code:
// never the email, the password or the message (it can echo request data).
function logAuthFailure(operation: string, error: AuthError): void {
  console.error(`[auth] ${operation} failed`, {
    name: error.name,
    status: error.status,
    code: error.code,
  });
}

export async function signInWithPassword(
  email: string,
  password: string,
): Promise<SignInResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return { ok: true };
  if (error.status === 429) return { ok: false, reason: "rate_limited" };
  if (isServiceFailure(error)) {
    logAuthFailure("signInWithPassword", error);
    return { ok: false, reason: "unavailable" };
  }
  // Wrong email, wrong password, unconfirmed email...: one reason, so the UI cannot reveal
  // whether an account exists.
  return { ok: false, reason: "invalid_credentials" };
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  // Local scope: closes this device's session. Closing every session is a dashboard action (§3.4).
  await supabase.auth.signOut({ scope: "local" });
}

// Sends the recovery email. The link comes from the email template (token_hash flow:
// /auth/confirm?token_hash=...&type=recovery&next=/reset-password/new), not from this call.
// The result is not returned on purpose: the UI answers the same way whether or not the
// address exists. Failures (rate limit 429 included) are only logged server-side, without email.
export async function requestPasswordReset(email: string): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email);
  if (error) logAuthFailure("resetPasswordForEmail", error);
}

// Exchanges the token_hash of the recovery link for a session (written in the cookies).
export async function verifyRecoveryToken(tokenHash: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.verifyOtp({
    token_hash: tokenHash,
    type: "recovery",
  });
  return !error;
}

export type UpdatePasswordResult =
  | { ok: true }
  | {
      ok: false;
      reason: "weak_password" | "same_password" | "insufficient_aal" | "failed";
    };

export async function updatePassword(
  password: string,
): Promise<UpdatePasswordResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password });
  if (!error) return { ok: true };
  if (error.code === "weak_password")
    return { ok: false, reason: "weak_password" };
  if (error.code === "same_password")
    return { ok: false, reason: "same_password" };
  // GoTrue refuses a password change from an aal1 session when the user has a verified MFA
  // factor. The recovery flow with TOTP is decided before task 0.5; here it only gets a clear
  // message instead of the generic failure.
  if (error.code === "insufficient_aal")
    return { ok: false, reason: "insufficient_aal" };
  logAuthFailure("updateUser", error);
  return { ok: false, reason: "failed" };
}
