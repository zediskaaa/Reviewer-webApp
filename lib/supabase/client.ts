import { createBrowserClient } from "@supabase/ssr";
import { getAuthCookieOptions } from "@/lib/supabase/cookie-options";
import { getSupabaseEnv } from "@/lib/supabase/env";

let browserClient: ReturnType<typeof createBrowserClient> | null = null;

export function createClient() {
  if (!browserClient) {
    const { url, publishableKey } = getSupabaseEnv();
    const isSecure =
      typeof window !== "undefined" && window.location.protocol === "https:";

    browserClient = createBrowserClient(url, publishableKey, {
      cookieOptions: getAuthCookieOptions(isSecure),
    });
  }
  return browserClient;
}
