"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { requestPasswordReset, updatePassword } from "@/lib/core/auth";
import { resetRedirectUrl } from "@/lib/core/origin";
import { AFTER_RECOVERY_PATH, HOME_PATH } from "@/lib/core/routes";
import { requireAal2 } from "@/lib/core/session";

export type ResetRequestState = { sent: boolean; error?: string };

// Always answers "sent", whether or not the address exists (no account enumeration).
// Errors (429 included) are logged server-side by requestPasswordReset, without the email.
export async function requestReset(
  _previous: ResetRequestState,
  formData: FormData,
): Promise<ResetRequestState> {
  const email = String(formData.get("email") ?? "").trim();
  // Independent of the email, so it reveals nothing about the account.
  const redirectTo = resetRedirectUrl((await headers()).get("origin"));
  if (!redirectTo) {
    console.error("[auth] password reset refused: origin not allowed");
    return {
      sent: false,
      error:
        "Da questo indirizzo non si può chiedere il link: apri l'app dal suo indirizzo abituale.",
    };
  }
  if (email) await requestPasswordReset(email, redirectTo);
  return { sent: true };
}

export type NewPasswordState = { error: string | null };

const UPDATE_ERRORS = {
  weak_password:
    "Password troppo debole: almeno 12 caratteri, con minuscole, maiuscole, cifre e simboli.",
  same_password: "La nuova password deve essere diversa da quella attuale.",
  // Only if the session lost aal2 between requireAal2() and the call (ADR-0009).
  insufficient_aal:
    "Per cambiare la password serve di nuovo il codice del secondo fattore: ricarica la pagina e inseriscilo.",
  failed: "Non è stato possibile cambiare la password. Riprova.",
} as const;

// Needs the recovery session upgraded to aal2 with the TOTP code (ADR-0009), checked again
// here: a server action is a public endpoint and does not inherit the page's check.
export async function setNewPassword(
  _previous: NewPasswordState,
  formData: FormData,
): Promise<NewPasswordState> {
  await requireAal2(AFTER_RECOVERY_PATH);

  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password !== confirm) return { error: "Le due password non coincidono." };

  const result = await updatePassword(password);
  if (!result.ok) return { error: UPDATE_ERRORS[result.reason] };
  redirect(HOME_PATH);
}
