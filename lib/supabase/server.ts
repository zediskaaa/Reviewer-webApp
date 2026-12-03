import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseEnv } from "@/lib/supabase/env";

export async function createServerSupabaseClient() {
  const cookieStore = await cookies();
  const { url, publishableKey } = getSupabaseEnv();

  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, options)
          );
        } catch {
          // Called from a Server Component; session refresh is handled in proxy.ts
        }
      },
    },
  });
}

/**
 * Cookie-less public read-only client for public study pages.
 * Keeps public queries completely isolated from administrator cookies.
 */
export function createPublicServerClient() {
  const { url, publishableKey } = getSupabaseEnv();
  return createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return [];
      },
      setAll() {
        // No-op for public read-only queries
      },
    },
  });
}
