import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "@/lib/db/database.types";
import { supabasePublicEnv } from "./env";

// From the verified claims of getClaims(). The factors are not read here: the only source
// without a network call is the session stored in the cookie (unverified), so /mfa/verify,
// which asks the Auth server, decides whether the user must enroll instead.
export type ProxySession = { aal: "aal1" | "aal2" };

// Refreshes the Supabase session cookies for this request (called by proxy.ts).
// Returns the response that carries the refreshed cookies and the session, or null without one.
// This is only an optimistic check: pages, route handlers and server actions verify again.
export async function updateSession(
  request: NextRequest,
): Promise<{ response: NextResponse; session: ProxySession | null }> {
  const { url, publishableKey } = supabasePublicEnv();
  let response = NextResponse.next({ request });

  const supabase = createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        // Refreshed tokens go both to the request (for the page rendered now) and to the
        // response (for the browser).
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
        // No-store headers: a response that sets auth cookies must never be cached by a CDN.
        for (const [key, value] of Object.entries(headers)) {
          response.headers.set(key, value);
        }
      },
    },
  });

  // getClaims() verifies the JWT (and refreshes it if expired); nothing may run between
  // creating the client and this call, or the refreshed cookies could be lost.
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { response, session: null };
  return {
    response,
    session: { aal: data.claims.aal === "aal2" ? "aal2" : "aal1" },
  };
}

// Redirect that keeps the cookies written by updateSession (e.g. a cleared or refreshed session).
// `path` is an internal path, optionally with its own query (the request's query is dropped).
export function redirectWithCookies(
  request: NextRequest,
  from: NextResponse,
  path: string,
): NextResponse {
  const target = new URL(path, request.nextUrl.origin);
  const redirect = NextResponse.redirect(target);
  for (const cookie of from.cookies.getAll()) {
    redirect.cookies.set(cookie);
  }
  const cacheControl = from.headers.get("Cache-Control");
  if (cacheControl) redirect.headers.set("Cache-Control", cacheControl);
  return redirect;
}
