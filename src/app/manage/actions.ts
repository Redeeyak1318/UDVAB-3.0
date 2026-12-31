"use server";

import { redirect, RedirectType } from "next/navigation";
import { cookies } from "next/headers";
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

async function startGoogle(invitation = false) {
  const store = await cookies();
  const path = invitation ? "/manage/invitation" : "/manage";
  let destination = path + "?signin=failed";
  store.delete("udvab-invite-return");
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
        if (invitation) store.set("udvab-invite-return", "1", {
          path: "/", maxAge: 600, httpOnly: true, sameSite: "lax", secure: origin.startsWith("https:"),
        });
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

export async function invitationSignIn() {
  await startGoogle(true);
}

export async function invitationSwitch() {
  await endSession();
  await startGoogle(true);
}

export async function switchAccount() {
  await endSession();
  await startGoogle();
}

export async function signOut() {
  await endSession();
  redirect("/manage", RedirectType.replace);
}
