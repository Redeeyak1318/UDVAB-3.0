"use server";

import { randomUUID } from "node:crypto";
import { reviewDraft } from "@/services/managed-updates";
import { revalidatePath } from "next/cache";
import { requireOrganizer } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";
import { readEvent, type EventDB } from "@/services/managed-events";
import { downloadPoster, PosterError, retirePoster, uploadPoster } from "@/services/event-posters";
import { managedSchedule } from "@/services/managed-schedule";
import { scheduleWarnings } from "@/lib/events/programme";
import { validateEvent } from "@/lib/events/editor-validation";
import { eventId, type Outcome, type OrganizerEvent } from "@/lib/events/management";

const conflict = "This event changed or is no longer available. Review the latest version in a new tab before saving.";
const uncertain = "Save could not be confirmed. Check the event list before retrying.";
const cleanup = " An unused poster may need manual review in Storage.";

async function persist(db: EventDB, current: OrganizerEvent | null, values: Record<string, unknown>,
  retained: string | null, file: Blob | null): Promise<Outcome> {
  let uploaded: string | null = null;
  try {
    if (file) uploaded = await uploadPoster(db, file);
    const path = uploaded ?? retained;
    const payload = { ...values, poster_path: path };
    const mutation = current
      ? db.from("events").update(payload).eq("id", current.id).eq("updated_at", current.updated_at)
      : db.from("events").insert(payload);
    const result = await mutation.select("id,updated_at").maybeSingle<{ id: string; updated_at: string }>();
    if (result.error || !result.data) {
      // A network interruption can happen after commit. Never delete a possibly
      // referenced upload on an ambiguous response.
      const definitive = !result.error || (result.status >= 400 && result.status < 500);
      const warning = uploaded && (!definitive || !await retirePoster(db, uploaded)) ? cleanup : "";
      if (result.error?.code === "23505") return {
        message: "Choose another slug." + warning, errors: { slug: "This slug already exists." },
      };
      if (!result.error) return { message: conflict + warning };
      return { message: (result.error.code === "42501" ? "Access denied. Check your membership." :
        definitive ? "The database rejected these event settings. Check the fields and your access." : uncertain) + warning };
    }
    const leftover = current?.poster_path && current.poster_path !== path && !await retirePoster(db, current.poster_path);
    revalidatePath("/manage/dashboard", "layout");
    const review=current ? await reviewDraft(db,current.id,result.data.updated_at) : undefined;
    return { saved: result.data.id, review, message: "Event saved.", cleanup: Boolean(leftover) };
  } catch (error) {
    if (error instanceof PosterError) return { message: error.message, errors: { poster: error.message } };
    return { message: uncertain + (uploaded ? cleanup : "") };
  }
}

export async function saveEvent(id: string | null, version: string | null, form: FormData): Promise<Outcome> {
  await requireOrganizer();
  if (!(form instanceof FormData) || (id !== null && (typeof id !== "string" || !eventId.test(id)))) {
    return { message: "Invalid event request." };
  }
  try {
    const db = await createClient(true);
    const current = id ? await readEvent(db, id) : null;
    if (id && (!current || current.updated_at !== version)) return { message: conflict };
    const { values, errors, upload, original } = validateEvent(form, current, Date.now());
    if (Object.keys(errors).length) return { message: "Correct the highlighted fields.", errors };
    if (values.starts_at && values.ends_at && values.venue && values.publication_status !== "archived" &&
        (!current || current.starts_at !== values.starts_at || current.ends_at !== values.ends_at ||
          current.venue !== values.venue || current.schedule_override !== values.schedule_override ||
          current.publication_status !== values.publication_status ||
          current.registration_opens_at !== values.registration_opens_at ||
          current.registration_deadline !== values.registration_deadline)) {
      const { items } = await managedSchedule();
      const warnings = scheduleWarnings(items, values, "event", id);
      if (warnings.length && form.get("confirmation") !== JSON.stringify(warnings)) {
        return { warnings, message: "Review the schedule conflicts before saving." };
      }
    }
    return await persist(db, current, values, original, upload);
  } catch { return { message: uncertain }; }
}

export async function changeEvent(id: string, version: string, action: string): Promise<Outcome> {
  await requireOrganizer();
  if (typeof id !== "string" || !eventId.test(id)) return { message: "Invalid event." };
  try {
    const db = await createClient(true);
    const current = await readEvent(db, id);
    if (!current || current.updated_at !== version) return { message: conflict };
    if (action === "duplicate") {
      const poster = current.poster_path ? await downloadPoster(db, current.poster_path) : null;
      const copy = {
        ...current, title: (current.title.slice(0, 170) + " (copy)"),
        slug: current.slug.slice(0, 100).replace(/-$/, "") + "-copy-" + randomUUID().slice(0, 8),
        publication_status: "draft", published_at: null, expires_at: null, is_featured: false,
        registration_status_override: "closed", registration_opens_at: null,
        registration_deadline: null, registration_url: null, schedule_changed: false,
      };
      const payload: Record<string, unknown> = copy;
      delete payload.id;
      delete payload.updated_at;
      return await persist(db, null, payload, null, poster);
    }
    const state = current.publication_status;
    if ((action === "archive" && state !== "archived") || (action === "restore" && state === "archived") ||
        (action === "unpublish" && (state === "scheduled" || state === "published"))) {
      return await persist(db, current, {
        publication_status: action === "archive" ? "archived" : "draft", published_at: null, expires_at: null,
      }, current.poster_path, null);
    }
    return { message: "This action is unavailable for the current event." };
  } catch (error) {
    return { message: error instanceof PosterError ? error.message : uncertain };
  }
}
