import { createBrowserClient } from "@supabase/ssr";
import type { Database } from "@/lib/db/database.types";
import { supabasePublicEnv } from "./env";

// Supabase client for Client Components (publishable key only, session in cookies shared with
// the server). Not used by the auth flows of phase 0, which all run on the server.
export function createSupabaseBrowserClient() {
  const { url, publishableKey } = supabasePublicEnv();
  return createBrowserClient<Database>(url, publishableKey);
}
