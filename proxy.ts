import type { NextRequest } from "next/server";
import { HOME_PATH, LOGIN_PATH, isPublicPath } from "@/lib/core/routes";
import { redirectWithCookies, updateSession } from "@/lib/db/supabase/proxy";

// Next 16 proxy (formerly middleware): keeps the Supabase session cookies fresh and sends
// requests without a session to /login. It is NOT the security boundary: every page, route
// handler and server action checks the user again with requireUser() (lib/core/session.ts).
export async function proxy(request: NextRequest) {
  const { response, hasSession } = await updateSession(request);
  const { pathname } = request.nextUrl;

  if (!hasSession && !isPublicPath(pathname)) {
    return redirectWithCookies(request, response, LOGIN_PATH);
  }
  if (hasSession && pathname === LOGIN_PATH) {
    return redirectWithCookies(request, response, HOME_PATH);
  }
  return response;
}

export const config = {
  // Everything except Next's static assets and image files.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
