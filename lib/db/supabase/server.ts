import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import type { Database } from "@/lib/db/database.types";
import { supabasePublicEnv } from "./env";

// Supabase client for Server Components, Server Actions and Route Handlers. One per request:
// it carries the request cookies, so it must never be shared or cached (ADR-0008).
export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = supabasePublicEnv();

  return createServerClient<Database>(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, options);
          }
        } catch {
          // Server Components cannot write cookies. Harmless: proxy.ts refreshes the session
          // cookies on every request, and Server Actions / Route Handlers can write them.
        }
      },
    },
  });
}
