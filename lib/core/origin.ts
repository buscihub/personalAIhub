import { CONFIRM_PATH } from "./routes";

// Origins of this app that a reset link may come back to (ADR-0010). On Vercel: the production,
// branch and deployment addresses, set by the platform and not by the request. Elsewhere
// (development, E2E): localhost on any port.
function isAllowedOrigin(origin: string): boolean {
  if (!process.env.VERCEL) return /^http:\/\/localhost:\d{1,5}$/.test(origin);
  return [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_URL,
  ].some((host) => host && origin === `https://${host}`);
}

// Absolute /auth/confirm URL on the requesting origin, or null if that origin is not ours.
// `origin` is the Origin header: the browser sets it on every server action, and Next refuses the
// action if it differs from the host, so it is the host that receives the code verifier cookie.
// A forged header can at most name another allowed origin. Exact comparison, no prefixes.
export function resetRedirectUrl(origin: string | null): string | null {
  if (!origin || !isAllowedOrigin(origin)) return null;
  return `${origin}${CONFIRM_PATH}`;
}
