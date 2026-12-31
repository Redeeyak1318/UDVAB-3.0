"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { organizerAccess } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";

export async function acceptInvitation(id: string) {
  const access = await organizerAccess();
  if (access.state === "authorized") redirect("/manage/dashboard");
  if (access.state !== "denied" || typeof id !== "string") redirect("/manage/invitation");
  let accepted = false;
  try {
    const db = await createClient(true);
    const review = await db.rpc("my_admin_invitation").single();
    const current = review.data;
    if (!review.error && current && typeof current === "object" && "invitation_id" in current &&
        current.invitation_id === id && "state" in current && current.state === "pending") {
      const { error } = await db.rpc("accept_invitation", { invitation_id: id });
      if (!error) {
        revalidatePath("/manage/dashboard", "layout");
        accepted = (await organizerAccess()).state === "authorized";
      }
    }
  } catch {
    // Re-read the database on the review page, including ambiguous network failures.
  }
  redirect(accepted ? "/manage/dashboard" : "/manage/invitation?review=retry");
}
