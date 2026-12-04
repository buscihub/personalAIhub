import { Secret, TOTP } from "otpauth";

// The code Google Authenticator would show now, for a base32 secret (SHA-1, 6 digits, 30 s:
// the parameters Supabase uses for TOTP factors).
export function totpCode(secret: string): string {
  return new TOTP({
    secret: Secret.fromBase32(secret),
    algorithm: "SHA1",
    digits: 6,
    period: 30,
  }).generate();
}

// A 6-digit code that is surely wrong now (the right one, shifted by one digit).
export function wrongCode(secret: string): string {
  const right = totpCode(secret);
  return right
    .split("")
    .map((digit) => String((Number(digit) + 1) % 10))
    .join("");
}
