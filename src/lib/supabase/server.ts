import "server-only";
import { createServerClient, type SetAllCookies } from "@supabase/ssr";
import { cookies } from "next/headers";
import { cookieOptions, supabaseConfig } from "./config";

export async function createClient(writable = false) {
  const store = await cookies();
  const { url, key } = supabaseConfig();
  return createServerClient(url, key, {
    cookieOptions,
    global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    cookies: {
      getAll: () => store.getAll(),
      setAll(values: Parameters<SetAllCookies>[0]) {
        // Proxy persists refreshes for read-only Server Components. Actions and
        // the callback also send private no-store headers on every response.
        if (writable) for (const { name, value, options } of values) store.set(name, value, options);
      },
    },
  });
}

export async function clearSessionCookies() {
  const store = await cookies();
  const key = cookieOptions.name;
  for (const { name } of store.getAll()) {
    if (name === key || name.startsWith(key + ".") || name.startsWith(key + "-")) store.delete(name);
  }
}
