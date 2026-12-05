import { createClient } from "@supabase/supabase-js";
import { supabaseServiceRoleKey, supabaseUrl } from "@/lib/env";

/**
 * Service-role client. SERVER ONLY — never import from a Client Component.
 * Used for audited writes through transaction functions; RLS is bypassed, so
 * every caller must first pass requireRole().
 */
export function createAdminSupabase() {
  return createClient(supabaseUrl(), supabaseServiceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
