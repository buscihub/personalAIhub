"use server";

import { redirect } from "next/navigation";
import { requestPasswordReset, updatePassword } from "@/lib/core/auth";
import { HOME_PATH } from "@/lib/core/routes";
import { requireUser } from "@/lib/core/session";

export type ResetRequestState = { sent: boolean };

// Always answers "sent", whether or not the address exists (no account enumeration).
// Errors (429 included) are logged server-side by requestPasswordReset, without the email.
export async function requestReset(
  _previous: ResetRequestState,
  formData: FormData,
): Promise<ResetRequestState> {
  const email = String(formData.get("email") ?? "").trim();
  if (email) await requestPasswordReset(email);
  return { sent: true };
}

export type NewPasswordState = { error: string | null };

const UPDATE_ERRORS = {
  weak_password:
    "Password troppo debole: almeno 12 caratteri, con minuscole, maiuscole, cifre e simboli.",
  same_password: "La nuova password deve essere diversa da quella attuale.",
  insufficient_aal:
    "Questo account ha la verifica in due passaggi: per cambiare la password la sessione deve aver verificato anche il secondo fattore. Da qui non è possibile completare il cambio.",
  failed: "Non è stato possibile cambiare la password. Riprova.",
} as const;

// Needs the session opened by the recovery link (/auth/confirm), checked again here: a server
// action is a public endpoint and does not inherit the page's check.
export async function setNewPassword(
  _previous: NewPasswordState,
  formData: FormData,
): Promise<NewPasswordState> {
  await requireUser();

  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password !== confirm) return { error: "Le due password non coincidono." };

  const result = await updatePassword(password);
  if (!result.ok) return { error: UPDATE_ERRORS[result.reason] };
  redirect(HOME_PATH);
}
