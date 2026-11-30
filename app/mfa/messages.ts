import type { MfaFailureReason } from "@/lib/core/auth";
import {
  RATE_LIMITED_MESSAGE,
  UNAVAILABLE_MESSAGE,
} from "@/app/login/messages";

export const INVALID_CODE_MESSAGE =
  "Codice non valido. Controlla Google Authenticator e riprova.";
export { UNAVAILABLE_MESSAGE };

export const VERIFY_ERRORS: Record<MfaFailureReason, string> = {
  invalid_code: INVALID_CODE_MESSAGE,
  expired: "La verifica è scaduta: ricarica la pagina e riprova.",
  rate_limited: RATE_LIMITED_MESSAGE,
  unavailable: UNAVAILABLE_MESSAGE,
};

// Every visit to /mfa/enroll replaces the pending factor with a new one (startTotpEnrollment),
// so the form of an older visit (a reload, a second tab) points to a factor that no longer
// exists. The message says what happened and what to do, instead of a generic "expired".
export const ENROLL_REPLACED_MESSAGE =
  "Questo codice QR è stato sostituito da uno più recente (la pagina è stata ricaricata o aperta in un'altra scheda). Usa il codice QR più recente, oppure ricarica la pagina; se avevi già aggiunto questo codice in Google Authenticator, eliminalo e inquadra quello nuovo.";

export const ENROLL_ERRORS: Record<MfaFailureReason, string> = {
  ...VERIFY_ERRORS,
  // During enrollment "expired" means the factor is gone (mfa_factor_not_found): it was
  // replaced between the check in confirmEnrollment and the verification.
  expired: ENROLL_REPLACED_MESSAGE,
};
