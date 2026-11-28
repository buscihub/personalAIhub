import { redirect } from "next/navigation";
import { connection } from "next/server";
import { createSupabaseServerClient } from "@/lib/db/supabase/server";
import { LOGIN_PATH } from "./routes";

export type AuthenticatorAssuranceLevel = "aal1" | "aal2";

export type SessionUser = {
  id: string;
  email: string | null;
  aal: AuthenticatorAssuranceLevel;
};

// The current user, or null. Uses auth.getClaims(), which verifies the JWT signature (and the
// expiry): never auth.getSession(), whose cookie content is not verified on the server.
// Reads cookies: with Cache Components call it inside <Suspense>, a route handler or a server
// action, and never inside "use cache" (ADR-0008).
export async function getSession(): Promise<SessionUser | null> {
  // Request time only: verifying the JWT compares its expiry with the clock, which Cache
  // Components refuses during prerendering (also the per-session prefetch). connection() keeps
  // the session check out of every prerender, so it always runs fresh on the request.
  await connection();
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;

  const { claims } = data;
  return {
    id: claims.sub,
    email: claims.email ?? null,
    aal: claims.aal === "aal2" ? "aal2" : "aal1",
  };
}

// The current user; without one, redirects to /login (redirect() throws, so it never returns).
// The real protection of every page, route handler and server action: proxy.ts is only optimistic.
export async function requireUser(): Promise<SessionUser> {
  const user = await getSession();
  if (!user) redirect(LOGIN_PATH);
  return user;
}
