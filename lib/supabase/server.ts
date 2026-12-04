import { createServerClient } from "@supabase/ssr";
import { cookies, headers } from "next/headers";
import { getAuthCookieOptions } from "@/lib/supabase/cookie-options";
import { getSupabaseEnv } from "@/lib/supabase/env";

async function isSecureServerRequest(): Promise<boolean> {
  try {
    const hdrs = await headers();
    const proto = hdrs.get("x-forwarded-proto");
    if (proto) {
      return proto.split(",")[0]?.trim() === "https";
    }
    const host = hdrs.get("x-forwarded-host") || hdrs.get("host") || "";
    if (host.startsWith("localhost") || host.startsWith("127.0.0.1")) {
      return false;
    }
  } catch {
    // Outside request scope
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim() ?? "";
  if (siteUrl.startsWith("https://")) return true;
  if (siteUrl.startsWith("http://")) return false;
  return process.env.NODE_ENV === "production";
}

export async function createServerSupabaseClient() {
  const [cookieStore, isSecure] = await Promise.all([
    cookies(),
    isSecureServerRequest(),
  ]);
  const { url, publishableKey } = getSupabaseEnv();

  return createServerClient(url, publishableKey, {
    cookieOptions: getAuthCookieOptions(isSecure),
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
