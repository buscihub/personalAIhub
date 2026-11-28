// Same text for wrong email and wrong password: the form must not reveal whether an account exists.
export const INVALID_CREDENTIALS_MESSAGE = "Email o password non corretti.";
export const RATE_LIMITED_MESSAGE =
  "Troppi tentativi. Aspetta qualche minuto e riprova.";
// Auth service down or unreachable: not a credentials problem, so it gets its own text.
export const UNAVAILABLE_MESSAGE = "Servizio non disponibile, riprova.";
