"use server";

import { redirect } from "next/navigation";
import { signInWithPassword } from "@/lib/core/auth";
import { MFA_ENROLL_PATH, MFA_VERIFY_PATH } from "@/lib/core/routes";

import {
  INVALID_CREDENTIALS_MESSAGE,
  RATE_LIMITED_MESSAGE,
  UNAVAILABLE_MESSAGE,
} from "./messages";

const SIGN_IN_ERRORS = {
  invalid_credentials: INVALID_CREDENTIALS_MESSAGE,
  rate_limited: RATE_LIMITED_MESSAGE,
  unavailable: UNAVAILABLE_MESSAGE,
} as const;

export type LoginState = { error: string | null };

export async function login(
  _previous: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { error: INVALID_CREDENTIALS_MESSAGE };

  const result = await signInWithPassword(email, password);
  if (!result.ok) return { error: SIGN_IN_ERRORS[result.reason] };
  // The password alone opens an aal1 session: straight to the second step (D23), instead of a
  // protected page that would only bounce the user there.
  redirect(result.hasVerifiedFactor ? MFA_VERIFY_PATH : MFA_ENROLL_PATH);
}
