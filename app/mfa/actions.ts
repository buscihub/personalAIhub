"use server";

import { redirect } from "next/navigation";
import { getFactorStatus, verifyTotpCode } from "@/lib/core/auth";
import {
  MFA_ENROLL_PATH,
  MFA_VERIFY_PATH,
  afterMfaPath,
  mfaPathWithNext,
} from "@/lib/core/routes";
import { requireUser } from "@/lib/core/session";
import {
  ENROLL_ERRORS,
  ENROLL_REPLACED_MESSAGE,
  INVALID_CODE_MESSAGE,
  UNAVAILABLE_MESSAGE,
  VERIFY_ERRORS,
} from "./messages";

export type MfaFormState = { error: string | null };

// Six digits; spaces are tolerated because authenticator apps show the code as "123 456".
function readCode(formData: FormData): string | null {
  const code = String(formData.get("code") ?? "").replace(/\s/g, "");
  return /^\d{6}$/.test(code) ? code : null;
}

// Second factor at login (and in the recovery flow, ADR-0009). Needs only a user (aal1): it is
// the step that upgrades the session to aal2. The factor is chosen here, never from the form.
export async function verifyMfa(
  _previous: MfaFormState,
  formData: FormData,
): Promise<MfaFormState> {
  const next = afterMfaPath(String(formData.get("next") ?? ""));
  const user = await requireUser();
  if (user.aal === "aal2") redirect(next);

  const code = readCode(formData);
  if (!code) return { error: INVALID_CODE_MESSAGE };

  const factors = await getFactorStatus();
  if (!factors) return { error: UNAVAILABLE_MESSAGE };
  const factorId = factors.verifiedTotpIds[0];
  if (!factorId) redirect(mfaPathWithNext(MFA_ENROLL_PATH, next));

  const result = await verifyTotpCode(factorId, code);
  if (!result.ok) return { error: VERIFY_ERRORS[result.reason] };
  redirect(next);
}

// Confirms the first enrollment with a code from the new factor. Allowed only with zero
// verified factors (ADR-0002): with one already there, the user must verify it instead. The
// factor id comes from the form, so it must be one of this user's unverified factors.
export async function confirmEnrollment(
  _previous: MfaFormState,
  formData: FormData,
): Promise<MfaFormState> {
  const next = afterMfaPath(String(formData.get("next") ?? ""));
  const user = await requireUser();
  if (user.aal === "aal2") redirect(next);

  const code = readCode(formData);
  if (!code) return { error: INVALID_CODE_MESSAGE };

  const factors = await getFactorStatus();
  if (!factors) return { error: UNAVAILABLE_MESSAGE };
  if (factors.hasVerifiedFactor) {
    redirect(mfaPathWithNext(MFA_VERIFY_PATH, next));
  }
  const factorId = String(formData.get("factorId") ?? "");
  // Not (or no longer) a pending factor of this user: most often the one of an older page,
  // replaced when /mfa/enroll was opened again.
  if (!factors.unverifiedIds.includes(factorId)) {
    return { error: ENROLL_REPLACED_MESSAGE };
  }

  const result = await verifyTotpCode(factorId, code);
  if (!result.ok) return { error: ENROLL_ERRORS[result.reason] };
  redirect(next);
}
