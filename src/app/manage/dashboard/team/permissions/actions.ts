"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/services/team";
import { createClient } from "@/lib/supabase/server";
import { eventId } from "@/lib/events/management";
import { capabilities } from "@/lib/registration-foundation";

export async function saveAccess(target:string,expected:string,form:FormData) {
  await requireOwner();
  if (typeof target!=="string" || !eventId.test(target) || typeof expected!=="string" || !eventId.test(expected) ||
      !(form instanceof FormData) || form.get("confirmed")!=="yes") return "Review and confirm this change.";
  const broad:string[]=[], scoped:string[]=[];
  for (const [key] of capabilities) {
    const scope=form.get(key);
    if (scope==="global") broad.push(key);
    else if (scope==="assigned") scoped.push(key);
    else if (scope!=="none") return "Choose a scope for every capability.";
  }
  const selected:string[]=[];
  for (const id of form.getAll("event")) {
    if (typeof id!=="string" || !eventId.test(id)) return "Invalid event selection.";
    selected.push(id);
  }
  if (!!scoped.length!==!!selected.length) return "Choose events only for assigned access.";
  if (broad.length && form.get("broad")!=="yes") return "Confirm access to all current and future events.";
  const db=await createClient(true);
  const {data,error}=await db.rpc("save_registration_access",{target,expected,broad,scoped,selected});
  if (error?.code==="40001") return "Permissions changed. Reload and review the current grants.";
  if (error || typeof data!=="string") return "Access change not confirmed. Refresh and check membership and assignments.";
  revalidatePath("/manage/dashboard","layout");
  return null;
}
