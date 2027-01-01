import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cookieOptions, supabaseConfig } from "./config";

export const privateHeaders = {
  "Cache-Control": "private, no-cache, no-store, must-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

export async function refreshSession(request: NextRequest) {
  const pending: Parameters<SetAllCookies>[0] = [];
  const headers = new Headers(privateHeaders);
  // A native POST under no-referrer can serialize its Origin as null.
  if (process.env.NODE_ENV === "development" && process.env.UDVAB_LOCAL_FORMS_SETUP &&
      request.headers.get("host") === "localhost:3000" &&
      request.nextUrl.pathname === "/manage/dashboard/registrations/forms") {
    headers.set("Referrer-Policy", "same-origin");
  }
  // Server Actions write their own cookies. Never race a logout with a refresh.
  if (request.method !== "POST" && request.cookies.getAll().some(({ name }) =>
    name === cookieOptions.name || name.startsWith(cookieOptions.name + "."))) {
    try {
      const { url, key } = supabaseConfig();
      const supabase = createServerClient(url, key, {
        cookieOptions,
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll(values: Parameters<SetAllCookies>[0], cacheHeaders: Record<string, string>) {
            for (const cookie of values) {
              request.cookies.set(cookie.name, cookie.value);
              pending.push(cookie);
            }
            for (const [name, value] of Object.entries(cacheHeaders)) headers.set(name, value);
          },
        },
      });
      await supabase.auth.getClaims();
    } catch {
      // No access decision here. Each protected request verifies identity and RLS.
    }
  }
  const response = NextResponse.next({ request: { headers: request.headers } });
  headers.forEach((value, name) => response.headers.set(name, value));
  for (const { name, value, options } of pending) response.cookies.set(name, value, options);
  return response;
}
