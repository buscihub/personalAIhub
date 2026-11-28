// Paths reachable without a session. Everything else needs a logged-in user (and, from task
// 0.5, the second factor). /reset-password/new is NOT public: it needs the recovery session.
const PUBLIC_PATHS = new Set(["/login", "/reset-password", "/auth/confirm"]);

export const LOGIN_PATH = "/login";
export const HOME_PATH = "/";
// Where /auth/confirm sends a valid recovery link, and where it sends a missing or invalid one.
export const AFTER_RECOVERY_PATH = "/reset-password/new";
export const INVALID_LINK_PATH = "/reset-password?errore=link";

// Exact match on purpose: no prefixes (so /login/extra or /reset-password/new stay protected)
// and no trailing-slash variants. "/login/" is not public, which is fine: Next redirects it to
// "/login" (trailingSlash is false by default) before the page renders.
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname);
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
