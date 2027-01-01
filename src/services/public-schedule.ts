import "server-only";
import { publicCatalogue, publicReader } from "./public-events";
import type { PublicActivity, ScheduleItem } from "@/lib/events/schedule";

type Activity = {
  id: string; title: string; activity_type: string; description: string | null;
  starts_at: string; ends_at: string; venue: string; schedule_changed: boolean;
  schedule_override: "cancelled" | "postponed" | null; expires_at: string | null;
};

async function activities() {
  const db = publicReader();
  const rows: Activity[] = [];
  for (;;) {
    const { data, count, error } = await db.from("schedule_activities")
      .select("id,title,activity_type,description,starts_at,ends_at,venue,schedule_override,schedule_changed,expires_at", { count: "exact" })
      .order("starts_at").order("id").range(rows.length, rows.length + 499);
    if (error || !data || count === null) throw new Error("Activities unavailable");
    rows.push(...data);
    if (rows.length === count) return rows;
    if (!data.length || rows.length > count) throw new Error("Schedule changed");
  }
}

export async function publicSchedule(home = false) {
  // A failed standalone query must not take down the homepage event cards.
  const [catalogue, rows] = await Promise.all([
    publicCatalogue({ home }), activities().catch(() => null),
  ]);
  const { now } = catalogue;
  let refreshIn = catalogue.refreshIn;
  const entries = new Map<string, ScheduleItem>();
  for (const event of catalogue.events) entries.set(event.id, event);
  for (const row of rows ?? []) {
    const id = "activity-" + row.id;
    const item: PublicActivity = {
      activity: true, id, title: row.title, category: row.activity_type, description: row.description,
      startDateTime: row.starts_at, endDateTime: row.ends_at, venue: row.venue,
      scheduleOverride: row.schedule_override, scheduleChanged: row.schedule_changed,
      expiresAt: row.expires_at, serverNow: now, registrationDeadline: null,
    };
    entries.set(id, item);
    const remaining = Date.parse(row.expires_at ?? "") - now;
    if (remaining > 0) refreshIn = Math.min(refreshIn, remaining + 150);
  }
  return { items: [...entries.values()], now, refreshIn, unavailable: !rows };
}
