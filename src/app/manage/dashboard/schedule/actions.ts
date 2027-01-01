"use server";

import { reviewDraft } from "@/services/managed-updates";
import { revalidatePath } from "next/cache";
import { requireOrganizer } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";
import { managedSchedule } from "@/services/managed-schedule";
import { eventId, fieldTime } from "@/lib/events/management";
import { scheduleWarnings, type Entry, type SaveResult } from "@/lib/events/programme";

const conflict = "This item changed or is no longer available. Close the editor and refresh before saving again.";
const invalid = "Check the highlighted fields.";
type DateField = "starts_at" | "ends_at" | "published_at" | "expires_at";

function validate(form: FormData, current: Entry | undefined, linked: boolean, now: number) {
  const errors: Record<string,string> = {};
  function text(key: string, max = 200) {
    const input = form.get(key) ?? "";
    if (typeof input !== "string" || input.includes("\0") || input.length > max) {
      errors[key] = "Enter up to " + max + " characters.";
      return "";
    }
    return input.trim();
  }
  function date(key: DateField) {
    const input = text(key);
    if (!input) return null;
    const saved = current?.[key];
    if (saved && input === fieldTime(saved)) return saved;
    const ms = Date.parse(input + "+05:30");
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(input) || !Number.isFinite(ms) ||
        fieldTime(new Date(ms).toISOString()).slice(0,16) !== input) {
      errors[key] = "Enter a complete IST date and time.";
      return null;
    }
    return new Date(ms).toISOString();
  }
  const action = text("action");
  if (linked ? action !== "reschedule" : !["draft","scheduled","published","archived","duplicate"].includes(action)) {
    errors.action = "Invalid schedule action.";
  }
  if (!current && ["archived","duplicate"].includes(action)) errors.action = "Choose an existing activity.";
  const state = linked ? current?.publication_status : action === "duplicate" ? "draft" : action;
  const releasing = state === "scheduled" || state === "published";
  const override = text("schedule_override") || null;
  if (override && override !== "postponed" && override !== "cancelled") errors.schedule_override = "Choose a listed status.";
  const start = date("starts_at"), end = date("ends_at"), venue = text("venue");
  if (releasing && !start) errors.starts_at = "Enter the start date and time.";
  if (releasing && !end) errors.ends_at = "Enter the end date and time.";
  if (releasing && !venue) errors.venue = "Enter a venue.";
  if (end && (!start || Date.parse(end) <= Date.parse(start))) errors.ends_at = "End must follow start.";
  const timing = { starts_at: start, ends_at: end, venue: venue || null, schedule_override: override,
    schedule_changed: action !== "duplicate" && form.has("schedule_changed") };
  const title = linked ? current?.title : text("title",180);
  const type = linked ? current?.activity_type : text("activity_type",80);
  if (!title) errors.title = "Enter a title.";
  if (!type) errors.activity_type = "Enter an activity type.";
  const release = linked ? current?.published_at : state === "scheduled" ? date("published_at") :
    state === "published" ? (current?.published_at && Date.parse(current.published_at) <= now &&
      (current.publication_status === "scheduled" || current.publication_status === "published")
      ? current.published_at : new Date(now).toISOString()) : null;
  const expiry = linked ? current?.expires_at : releasing ? date("expires_at") : null;
  if (!linked && state === "scheduled" && (!release || Date.parse(release) <= now)) {
    errors.published_at = "Choose a future release or publish now.";
  }
  if (!linked && expiry && Date.parse(expiry) <= Math.max(now, release ? Date.parse(release) : now)) {
    errors.expires_at = "Expiry must be after release and in the future.";
  }
  const payload = linked ? timing : { ...timing, title, activity_type: type, description: text("description",10000) || null,
    publication_status: state, published_at: release, expires_at: expiry };
  return { errors, payload, timing, state, duplicate: action === "duplicate" };
}

export async function saveSchedule(source: string, id: string | null, version: string | null, form: FormData): Promise<SaveResult> {
  await requireOrganizer();
  const linked = source === "event";
  if ((!linked && source !== "activity") || !(form instanceof FormData) ||
      (id === null ? linked || version !== null : typeof id !== "string" || !eventId.test(id))) return { message: conflict };
  try {
    const { items, now } = await managedSchedule();
    const current = items.find(item => item.source === source && item.id === id);
    if (id && (!current || current.updated_at !== version)) return { message: conflict };
    const { errors, payload, timing, state, duplicate } = validate(form, current, linked, now);
    if (Object.keys(errors).length) return { message: invalid, errors };

    const warnings = scheduleWarnings(items, {
      ...timing, publication_status: state, registration_opens_at: current?.registration_opens_at,
      registration_deadline: current?.registration_deadline,
    }, linked ? "event" : "activity", duplicate ? null : id);
    // Rebuild the warnings on every attempt, including a confirmed resubmission.
    if (warnings.length && form.get("confirmation") !== JSON.stringify(warnings)) {
      return { warnings, message: "Review these venue or registration conflicts before proceeding." };
    }

    const db = await createClient(true);
    const table = linked ? "events" : "schedule_activities";
    const write = current && !duplicate
      ? db.from(table).update(payload).eq("id",current.id).eq("updated_at",current.updated_at)
      : db.from("schedule_activities").insert(payload);
    const { data, error } = await write.select("id,updated_at").maybeSingle<{id:string;updated_at:string}>();
    if (error) return { message: "Could not save the schedule. Check your permissions and input." };
    if (!data) return { message: conflict };
    revalidatePath("/manage/dashboard","layout");
    revalidatePath("/schedule");
    revalidatePath("/");
    const review=current && !duplicate ? await reviewDraft(db,data.id,data.updated_at) : undefined;
    return { saved: true, review, message: review ? "Schedule updated. An announcement draft is ready for review." : duplicate ? "Activity duplicated as a draft." : "Schedule saved." };
  } catch {
    return { message: "Save not confirmed. Check your connection and refresh before retrying." };
  }
}
