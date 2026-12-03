import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv, getSupabaseSecretKey } from "@/lib/supabase/env";

/**
 * Creates a server-only Supabase Admin client using the project secret key.
 * Used exclusively by authenticated administrator Server Actions/Components
 * for user account management (never for browsing users' private study data).
 */
export function createAdminSupabaseClient() {
  if (typeof window !== "undefined") {
    throw new Error("Admin Supabase client is strictly server-only.");
  }

  const { url } = getSupabaseEnv();
  const secretKey = getSupabaseSecretKey();

  return createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
