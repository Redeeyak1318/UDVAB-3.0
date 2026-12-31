import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

type Access =
  | { state: "signed-out" }
  | { state: "error" }
  | { state: "denied"; email?: string }
  | { state: "authorized"; user: User; role: "owner" | "admin"; memberSince: string };

export async function organizerAccess(): Promise<Access> {
  try {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error) {
      if (error.name === "AuthSessionMissingError" || error.status === 401 || error.status === 403 ||
          error.code === "session_not_found" || error.code === "refresh_token_not_found") {
        return { state: "signed-out" };
      }
      return { state: "error" };
    }
    if (!user) return { state: "signed-out" };
    // RLS additionally checks the Google identity, OAuth session and live role.
    const { data, error: lookupError } = await supabase.from("admin_members")
      .select("user_id, role, active, created_at").eq("user_id", user.id).eq("active", true).maybeSingle();
    if (lookupError) return { state: "error" };
    if (!data) return { state: "denied", email: user.email };
    if (data.user_id !== user.id || data.active !== true || (data.role !== "owner" && data.role !== "admin")) {
      return { state: "error" };
    }
    return { state: "authorized", user, role: data.role, memberSince: data.created_at };
  } catch {
    return { state: "error" };
  }
}

// React cache shares verification only within the current server render.
export const requireOrganizer = cache(async function requireOrganizer() {
  const access = await organizerAccess();
  if (access.state === "signed-out") redirect("/manage");
  if (access.state === "denied") redirect("/manage/access-denied");
  if (access.state === "error") redirect("/manage");
  return access;
});
