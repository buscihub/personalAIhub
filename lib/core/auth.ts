import type { AuthError } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/db/supabase/server";

// Auth operations of the app (rule 2: pages and routes do not call Supabase directly).
// There is deliberately no sign-up: the single account is created from the Supabase dashboard
// (D16, ADR-0002).

export type SignInResult =
  // A password login always gives an aal1 session; the factors tell which second step follows.
  | { ok: true; hasVerifiedFactor: boolean }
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
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (!error) {
    // The user comes in the Auth server's own answer to the login, not from a cookie.
    const factors = data.user?.factors ?? [];
    return {
      ok: true,
      hasVerifiedFactor: factors.some((factor) => factor.status === "verified"),
    };
  }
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

// Sends the recovery email with Supabase's standard link (ADR-0010). `redirectTo` must already be
// checked against the allowed origins (resetRedirectUrl). createServerClient uses PKCE: this call
// stores the code verifier in a cookie of this host, and only this browser can use the link.
// The result is not returned on purpose: the UI answers the same way whether or not the
// address exists. Failures (rate limit 429 included) are only logged server-side, without email.
export async function requestPasswordReset(
  email: string,
  redirectTo: string,
): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo,
  });
  if (error) logAuthFailure("resetPasswordForEmail", error);
}

// Exchanges the PKCE code of the recovery link for a session (written in the cookies). False if
// the verifier is missing (another browser), or the code is expired, used or not ours.
export async function exchangeRecoveryCode(code: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    logAuthFailure("exchangeCodeForSession", error);
    return false;
  }
  // auth-js stores the verifier as "<verifier>/recovery" for resetPasswordForEmail and returns
  // that suffix as redirectType (undeclared in the public type of 2.119). Any other kind of flow
  // has already opened a session by now, so it is closed again.
  const { redirectType } = data as { redirectType?: string | null };
  if (redirectType !== "recovery") {
    await supabase.auth.signOut({ scope: "local" });
    return false;
  }
  return true;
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
  // factor. setNewPassword passes through requireAal2() first (ADR-0009), so this is only a
  // fallback (e.g. the session changed between the check and the call).
  if (error.code === "insufficient_aal")
    return { ok: false, reason: "insufficient_aal" };
  logAuthFailure("updateUser", error);
  return { ok: false, reason: "failed" };
}

// ---- Second factor (TOTP, D23, ADR-0002) ----

// Factors of the current user, read with listFactors(): it calls getUser(), i.e. a request to
// the Auth server that validates the access token, so the answer is not the (unverified)
// content of the session cookie. null when the server could not answer.
export type FactorStatus = {
  verifiedTotpIds: string[];
  // Any verified factor counts for "this account has a second factor" (only TOTP is enabled).
  hasVerifiedFactor: boolean;
  unverifiedIds: string[];
};

export async function getFactorStatus(): Promise<FactorStatus | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error || !data) {
    if (error) logAuthFailure("listFactors", error);
    return null;
  }
  const verified = data.all.filter((factor) => factor.status === "verified");
  return {
    verifiedTotpIds: verified
      .filter((factor) => factor.factor_type === "totp")
      .map((factor) => factor.id),
    hasVerifiedFactor: verified.length > 0,
    unverifiedIds: data.all
      .filter((factor) => factor.status !== "verified")
      .map((factor) => factor.id),
  };
}

export type MfaFailureReason =
  "invalid_code" | "expired" | "rate_limited" | "unavailable";

export type MfaResult = { ok: true } | { ok: false; reason: MfaFailureReason };

function mfaFailure(operation: string, error: AuthError): MfaResult {
  if (error.status === 429) return { ok: false, reason: "rate_limited" };
  if (isServiceFailure(error)) {
    logAuthFailure(operation, error);
    return { ok: false, reason: "unavailable" };
  }
  // A challenge that expired or a factor that no longer exists (another tab restarted the
  // enrollment): the user has to start again, a new code would not help.
  if (
    error.code === "mfa_challenge_expired" ||
    error.code === "mfa_factor_not_found"
  ) {
    return { ok: false, reason: "expired" };
  }
  // mfa_verification_failed and any other refusal: the code is not accepted.
  return { ok: false, reason: "invalid_code" };
}

export type TotpEnrollment = {
  factorId: string;
  // data:image/svg+xml URL of the QR code, and the same secret in base32 for manual entry.
  qrCode: string;
  secret: string;
};

const TOTP_LABEL = "Hub personale";

// Starts the (only) TOTP enrollment. Unverified factors left by an interrupted enrollment are
// removed first: GoTrue keeps them, refuses a second one with the same friendly name
// (mfa_factor_name_conflict) and caps the number of factors. Removing an unverified factor
// is allowed with aal1; a verified one would need aal2, and the caller never gets here when a
// verified factor exists (only zero verified factors may enroll, ADR-0002).
// Returns null when the Auth server refuses or does not answer.
export async function startTotpEnrollment(
  unverifiedIds: string[],
): Promise<TotpEnrollment | null> {
  const supabase = await createSupabaseServerClient();
  for (const factorId of unverifiedIds) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId });
    if (error) {
      logAuthFailure("mfa.unenroll", error);
      return null;
    }
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: TOTP_LABEL,
    issuer: TOTP_LABEL,
  });
  if (error || !data) {
    if (error) logAuthFailure("mfa.enroll", error);
    return null;
  }
  return {
    factorId: data.id,
    qrCode: data.totp.qr_code,
    secret: data.totp.secret,
  };
}

// Verifies a TOTP code for a factor (challenge + verify). On success GoTrue issues an aal2
// session, which auth-js writes to the cookies: call it from a server action or route handler.
export async function verifyTotpCode(
  factorId: string,
  code: string,
): Promise<MfaResult> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId,
    code,
  });
  if (!error) return { ok: true };
  return mfaFailure("mfa.challengeAndVerify", error);
}
