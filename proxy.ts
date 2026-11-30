import type { NextRequest } from "next/server";
import {
  HOME_PATH,
  LOGIN_PATH,
  MFA_VERIFY_PATH,
  isMfaPath,
  isPublicPath,
  mfaPathWithNext,
} from "@/lib/core/routes";
import { redirectWithCookies, updateSession } from "@/lib/db/supabase/proxy";

// Next 16 proxy (formerly middleware): keeps the Supabase session cookies fresh and routes
// optimistically, like requireAal2(): no session → /login; aal1 outside the public and /mfa/*
// paths → /mfa/verify, which sends a user without a verified factor on to /mfa/enroll. It is
// NOT the security boundary: every page, route handler and server action checks again with
// requireAal2() (lib/core/session.ts).
export async function proxy(request: NextRequest) {
  const { response, session } = await updateSession(request);
  const { pathname } = request.nextUrl;

  if (!session) {
    if (isPublicPath(pathname)) return response;
    return redirectWithCookies(request, response, LOGIN_PATH);
  }
  if (pathname === LOGIN_PATH) {
    return redirectWithCookies(request, response, HOME_PATH);
  }
  if (
    session.aal !== "aal2" &&
    !isPublicPath(pathname) &&
    !isMfaPath(pathname)
  ) {
    // Only the pathname comes back after the code, as for /login (the query is dropped).
    return redirectWithCookies(
      request,
      response,
      mfaPathWithNext(MFA_VERIFY_PATH, pathname),
    );
  }
  return response;
}

export const config = {
  // Everything except Next's static assets and image files.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
