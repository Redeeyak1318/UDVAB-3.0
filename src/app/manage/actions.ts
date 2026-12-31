"use server";

import { redirect, RedirectType } from "next/navigation";
import { applicationOrigin } from "@/lib/auth/origin";
import { createClient, clearSessionCookies } from "@/lib/supabase/server";
import { supabaseConfig } from "@/lib/supabase/config";

async function endSession() {
  try {
    const supabase = await createClient(true);
    await supabase.auth.signOut({ scope: "local" });
  } catch {
    // Always remove the local session, including after a network failure.
  }
  await clearSessionCookies();
}

async function startGoogle() {
  let destination = "/manage?signin=failed";
  try {
    const origin = applicationOrigin();
    if (origin) {
      const supabase = await createClient(true);
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: new URL("/auth/callback", origin).href,
          queryParams: { prompt: "select_account" },
          skipBrowserRedirect: true,
        },
      });
      if (!error && data.url && new URL(data.url).origin === new URL(supabaseConfig().url).origin) {
        destination = data.url;
      }
    }
  } catch {
    // Only the fixed failure message reaches the browser.
  }
  redirect(destination, RedirectType.replace);
}

export async function signIn() {
  await startGoogle();
}

export async function switchAccount() {
  await endSession();
  await startGoogle();
}

export async function signOut() {
  await endSession();
  redirect("/manage", RedirectType.replace);
}
