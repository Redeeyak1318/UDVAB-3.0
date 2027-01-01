"use server";

import { revalidatePath } from "next/cache";
import { requireOrganizer } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";
import { effectivePublication, eventId, type Outcome } from "@/lib/events/management";
import { registrationValues } from "@/lib/events/editor-validation";
import { formUrl } from "@/lib/events/registration";
import { readEvent } from "@/services/managed-events";

const conflict = "This event changed or is unavailable. Review the latest version before saving again.";

export async function updateRegistration(id: string, version: string, operation: string, form?: FormData): Promise<Outcome> {
  await requireOrganizer();
  if (typeof id !== "string" || !eventId.test(id) || typeof version !== "string") return {message: conflict};
  try {
    const db = await createClient(true);
    const event = await readEvent(db,id);
    if (!event || event.updated_at !== version) return {message: conflict};
    const now = Date.now();
    const live = effectivePublication(event,now).effective === "published";
    const releasing = ["published","scheduled"].includes(event.publication_status);
    let values: Record<string,unknown>;
    if (operation === "save" && form instanceof FormData) {
      const controls = ["participation_type","registration_required","registration_status_override",
        "registration_opens_at","registration_deadline","registration_url","registration_fee","fee_basis","registration_instructions"];
      if (controls.some(name=>form.getAll(name).length!==1)) return {message:"Incomplete settings. Reload the editor and try again."};
      const errors: Record<string,string> = {};
      const fields = registrationValues(form,event,releasing,errors);
      if (fields.registration_status_override === "open" && event.schedule_override && event.registration_status_override !== "open") {
        errors.registration_status_override = "Restore the event schedule before enabling manual opening.";
      }
      if (Object.keys(errors).length) return {message:"Check the highlighted settings.",errors};
      values = fields;
    } else if (operation === "closed") {
      values = {registration_status_override:"closed"};
    } else if (operation === "open" || operation === "automatic") {
      const opening = Date.parse(event.registration_opens_at ?? "");
      const deadline = Date.parse(event.registration_deadline ?? "");
      if (operation === "open" && (!live || event.schedule_override || event.registration_required === false ||
          opening > now || deadline <= now || Date.parse(event.ends_at ?? "") <= now)) {
        return {message:"Cannot open now. Check publication, schedule, registration requirement and dates."};
      }
      if (opening >= deadline) return {message:"Deadline must follow opening."};
      if (operation === "open" || (releasing && event.registration_required !== false &&
          event.registration_opens_at && event.registration_deadline)) {
        const {data,error} = await db.rpc("editor_form",{event_id:id});
        if (error || typeof data !== "string" || !formUrl(data)) return {message:"Check the Google Forms responder link in registration settings."};
      }
      values = {registration_status_override:operation === "open" ? "open" : null};
    } else return {message:"Unknown registration action."};

    const result = await db.from("events").update(values).eq("id",id).eq("updated_at",event.updated_at)
      .select("id").maybeSingle();
    if (result.error) return {message:"Could not save. Check permissions and registration settings."};
    if (!result.data) return {message:conflict};
    revalidatePath("/manage/dashboard","layout");
    revalidatePath("/");
    revalidatePath("/events","layout");
    revalidatePath("/updates","layout");
    revalidatePath("/schedule");
    revalidatePath("/register");
    return {saved:id,message:operation==="automatic" ? "Automatic mode restored. Opening requires both times and an eligible form." : "Registration settings saved."};
  } catch {
    return {message:"Save not confirmed. Refresh and check the event before trying again."};
  }
}
