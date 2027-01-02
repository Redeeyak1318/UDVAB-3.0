import "server-only";
import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";
import { eventId, effectivePublication, nextRegistrationChange, type EventSummary, type OrganizerEvent, type ManagedRow } from "@/lib/events/management";
import { formUrl, registrationState } from "@/lib/events/registration";

export type EventDB = Awaited<ReturnType<typeof createClient>>;
const summary = "id,title,slug,category,venue,poster_path,poster_alt,is_featured,starts_at,ends_at,schedule_override,registration_required,registration_status_override,registration_opens_at,registration_deadline,participation_type,minimum_team_size,maximum_team_size,registration_fee,fee_basis,publication_status,published_at,expires_at,updated_at";
const columns = summary + ",short_description,description,schedule_changed,eligibility,rules,prizes,registration_instructions,coordinator_name,coordinator_contact";

export async function allRows<T>(load: (offset: number) => PromiseLike<{
  data: T[] | null; error: unknown; count: number | null;
}>) {
  const rows: T[] = [];
  for (;;) {
    const result = await load(rows.length);
    if (result.error || !result.data || result.count === null) throw new Error("Events unavailable");
    rows.push(...result.data);
    if (rows.length === result.count) return rows;
    if (!result.data.length || rows.length > result.count) throw new Error("Refresh events");
  }
}

export async function editorOptions() {
  await requireOrganizer();
  const db = await createClient();
  const events = await allRows<{ category: string; slug: string }>(offset =>
    db.from("events").select("category,slug", { count: "exact" }).order("id").range(offset, offset + 499));
  return {
    categories: [...new Set(["Robotics", "Programming", "Electronics", ...events.map(e => e.category)])].sort(),
    slugs: events.map(e => e.slug),
  };
}

export async function readEvent(db: EventDB, id: string) {
  if (!eventId.test(id)) return null;
  const { data, error } = await db.from("events").select(columns).eq("id", id).maybeSingle<OrganizerEvent>();
  if (error) throw new Error("Event unavailable");
  return data;
}

export async function editEvent(id: string) {
  await requireOrganizer();
  const db = await createClient();
  const event = await readEvent(db, id);
  if (!event) notFound();
  const { data, error } = await db.rpc("editor_form", { event_id: id });
  if (error || (data !== null && typeof data !== "string")) throw new Error("Could not load the registration settings");
  const lock = await db.rpc("form_link_locked",{target:id});
  return { event, formUrl: data ?? "", locked: lock.data===true };
}

async function status(db: EventDB, event: EventSummary, now: number): Promise<ManagedRow> {
  const publication = effectivePublication(event, now);
  // Resolve non-open states without loading a restricted URL. Only the RPC can
  // establish public availability, including explicit open without a deadline.
  const registration = registrationState({
    registrationStatusOverride: event.registration_status_override, registrationRequired: event.registration_required,
    registrationUrl: null, registrationDeadline: event.registration_deadline,
    registrationOpensAt: event.registration_opens_at, scheduleOverride: event.schedule_override,
    startDateTime: event.starts_at, endDateTime: event.ends_at,
  }, now);
  const row = { ...event, registration, ...publication,
    nextChange: nextRegistrationChange(event, now, publication.nextChange) };
  if (publication.effective === "published" && registration === "tba" && (event.registration_status_override === "open" ||
      (!event.registration_status_override && event.registration_opens_at && event.registration_deadline))) {
    const result = await db.rpc("registration_form", { event_id: event.id });
    if (result.error) throw new Error("Could not verify registration availability");
    if (typeof result.data === "string" && formUrl(result.data)) row.registration = "open";
  }
  return row;
}

export async function eventDirectory() {
  await requireOrganizer();
  const db = await createClient();
  const events = await allRows<EventSummary>(offset =>
    db.from("events").select(summary, { count: "exact" }).order("id").range(offset, offset + 499));
  const now = Date.now();
  const result: ManagedRow[] = [];
  for (let start = 0; start < events.length; start += 8) {
    result.push(...await Promise.all(events.slice(start, start + 8).map(event => status(db, event, now))));
  }
  return { items: result, serverNow: now };
}

export async function previewEvent(id: string) {
  await requireOrganizer();
  const db = await createClient();
  const event = await readEvent(db, id);
  if (!event) notFound();
  const serverNow = Date.now();
  return { ...event, ...await status(db, event, serverNow), serverNow };
}
