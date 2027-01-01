import "server-only";
import { requireOrganizer } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";
import { allRows } from "./managed-events";
import type { Entry } from "@/lib/events/programme";

export async function managedSchedule() {
  await requireOrganizer();
  const db = await createClient();
  type Base = Omit<Entry, "source" | "activity_type" | "description" | "registration_opens_at" | "registration_deadline">;
  const [events, activities] = await Promise.all([
    allRows<Base & Pick<Entry,"registration_opens_at" | "registration_deadline"> & { category: string }>(offset =>
      db.from("events").select("id,title,starts_at,ends_at,venue,schedule_override,schedule_changed,publication_status,published_at,expires_at,updated_at,category,registration_opens_at,registration_deadline", { count: "exact" })
        .order("id").range(offset, offset + 499)),
    allRows<Base & Pick<Entry,"activity_type" | "description">>(offset =>
      db.from("schedule_activities").select("id,title,starts_at,ends_at,venue,schedule_override,schedule_changed,publication_status,published_at,expires_at,updated_at,activity_type,description", { count: "exact" })
        .order("id").range(offset, offset + 499)),
  ]);
  const items: Entry[] = [
    ...events.map(({ category, ...event }) => ({ ...event, activity_type: category, description: null, source: "event" as const })),
    ...activities.map(item => ({ ...item, registration_opens_at: null, registration_deadline: null, source: "activity" as const })),
  ];
  return { items, now: Date.now() };
}
