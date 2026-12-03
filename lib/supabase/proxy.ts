import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { isAdminClaims } from "@/lib/supabase/auth";

export async function updateAdminSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });
  const { url, publishableKey } = getSupabaseEnv();

  const supabase = createServerClient(url, publishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) =>
          request.cookies.set(name, value)
        );
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          supabaseResponse.cookies.set(name, value, options)
        );
        Object.entries(headers).forEach(([key, value]) =>
          supabaseResponse.headers.set(key, value)
        );
      },
    },
  });

  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims ?? null;
  const isAdmin = isAdminClaims(claims);
  const isLoginRoute = request.nextUrl.pathname === "/admin/login";

  if (isLoginRoute) {
    if (isAdmin) {
      const target = request.nextUrl.clone();
      target.pathname = "/admin";
      target.search = "";
      return NextResponse.redirect(target);
    }
    return supabaseResponse;
  }

  if (!claims) {
    const target = request.nextUrl.clone();
    target.pathname = "/admin/login";
    target.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(target);
  }

  if (!isAdmin) {
    const target = request.nextUrl.clone();
    target.pathname = "/admin/login";
    target.searchParams.set("error", "forbidden");
    return NextResponse.redirect(target);
  }

  return supabaseResponse;
}
