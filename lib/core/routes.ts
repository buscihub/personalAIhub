// Paths reachable without a session. Everything else needs a logged-in user and, outside
// /mfa/*, the second factor (aal2). /reset-password/new is NOT public: it needs the recovery
// session upgraded to aal2 with the TOTP code (ADR-0009).
const PUBLIC_PATHS = new Set(["/login", "/reset-password", "/auth/confirm"]);

export const LOGIN_PATH = "/login";
export const HOME_PATH = "/";
export const INBOX_PATH = "/inbox";
export const DISCARDED_PATH = "/inbox/scartate";
export const TASKS_PATH = "/task";
export const NOTES_PATH = "/note";
export const AREAS_PATH = "/aree";
export const LINKS_PATH = "/collegamenti";
// Target of the recovery email link (redirectTo of the reset request, ADR-0010).
export const CONFIRM_PATH = "/auth/confirm";
// Where /auth/confirm sends a valid recovery link, and where it sends a missing or invalid one.
export const AFTER_RECOVERY_PATH = "/reset-password/new";
export const INVALID_LINK_PATH = "/reset-password?errore=link";
// Second factor: verification of the code (a verified factor exists) and first enrollment.
export const MFA_VERIFY_PATH = "/mfa/verify";
export const MFA_ENROLL_PATH = "/mfa/enroll";
const MFA_PATHS = new Set([MFA_VERIFY_PATH, MFA_ENROLL_PATH]);

// Exact match on purpose: no prefixes (so /login/extra or /reset-password/new stay protected)
// and no trailing-slash variants. "/login/" is not public, which is fine: Next redirects it to
// "/login" (trailingSlash is false by default) before the page renders.
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname);
}

// The second-factor pages: they need a user (aal1 is enough), not aal2. Exact match as above.
export function isMfaPath(pathname: string): boolean {
  return MFA_PATHS.has(pathname);
}

// Where to go once the second factor is done: an internal `next`, but never a second-factor
// page or the login (they would only bounce back), otherwise the home page.
export function afterMfaPath(next: string | null | undefined): string {
  const path = safeNextPath(next);
  const pathname = path.split(/[?#]/, 1)[0];
  if (isMfaPath(pathname) || pathname === LOGIN_PATH) return HOME_PATH;
  return path;
}

// URL of a second-factor page that brings the user back to `next` afterwards. The home page is
// the default destination, so it is left out of the query.
export function mfaPathWithNext(
  page: typeof MFA_VERIFY_PATH | typeof MFA_ENROLL_PATH,
  next: string | null | undefined,
): string {
  const target = afterMfaPath(next);
  if (target === HOME_PATH) return page;
  return `${page}?next=${encodeURIComponent(target)}`;
}

// Returns `next` only if it is an internal path of this app, otherwise `fallback`.
// Blocks open redirects: absolute URLs, protocol-relative "//host", "/\host" (browsers read the
// backslash as a slash), control characters and anything that would leave this origin.
// The check runs on the value that is RETURNED, after URL normalisation: dot segments can turn
// an innocent-looking input into "//host" ("/.//evil", "/a/..//evil", "/%2e//evil").
// Encoded slashes and backslashes ("/%2F/evil", "/%5Cevil") are rejected outright, in case a
// proxy or browser decodes them before resolving the redirect: the app never needs them in a
// path. The decoded path must pass the same check (e.g. no encoded control characters).
export function safeNextPath(
  next: string | null | undefined,
  fallback: string = HOME_PATH,
): string {
  if (!next || !isSafeInternalPath(next)) return fallback;

  const base = "http://internal.invalid";
  let parsed: URL;
  try {
    parsed = new URL(next, base);
  } catch {
    return fallback;
  }
  if (parsed.origin !== base) return fallback;

  const result = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  if (!isSafeInternalPath(result)) return fallback;
  if (/%(?:2f|5c)/i.test(parsed.pathname)) return fallback;

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return fallback; // malformed percent-encoding
  }
  if (!isSafeInternalPath(decodedPath)) return fallback;

  return result;
}

// Starts with exactly one "/", no backslash anywhere, no control characters.
function isSafeInternalPath(path: string): boolean {
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  if (path.includes("\\")) return false;
  return !/[\u0000-\u001f\u007f]/.test(path);
}
