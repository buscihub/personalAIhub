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

export const ENROLL_ERRORS: Record<MfaFailureReason, string> = {
  ...VERIFY_ERRORS,
  expired:
    "L'iscrizione è scaduta o è stata riaperta altrove: ricarica la pagina per un nuovo codice QR.",
};
