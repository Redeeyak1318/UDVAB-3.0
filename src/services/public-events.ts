import "server-only";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { supabaseConfig } from "@/lib/supabase/config";
import { site } from "@/config/site";
import { eventId, posterLimit, posterTypes, type OrganizerEvent } from "@/lib/events/management";
import { formUrl } from "@/lib/events/registration";
import { eventStatus } from "@/lib/events/status";
import type { PublicEvent } from "@/types/event";

const transport = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { fetch: (input: RequestInfo | URL, init?: RequestInit) =>
    fetch(input, { ...init, cache: "no-store" }) },
};

// Never bind cookies or an organizer access token to these reads.
export function publicReader() {
  const { url, key } = supabaseConfig();
  return createClient(url, key, transport);
}

const columns = "id,slug,title,category,short_description,description,poster_path,poster_alt,starts_at,ends_at,venue,participation_type,minimum_team_size,maximum_team_size,eligibility,rules,prizes,coordinator_name,coordinator_contact,registration_opens_at,registration_deadline,registration_required,registration_fee,fee_basis,registration_instructions,registration_status_override,schedule_override,schedule_changed,is_featured,expires_at,updated_at";
type Row = Omit<OrganizerEvent, "publication_status" | "published_at">;
const date = new Intl.DateTimeFormat("en-IN", { timeZone: site.timeZone, dateStyle: "medium" });
const time = new Intl.DateTimeFormat("en-IN", { timeZone: site.timeZone, hour: "numeric", minute: "2-digit", hour12: true });

async function authorizedForm(db: ReturnType<typeof publicReader>, id: string) {
  const { data, error } = await db.rpc("registration_form", { event_id: id });
  if (error) throw new Error("Registration unavailable");
  if (typeof data !== "string") return null;
  const link = formUrl(data);
  if (!link) return null;
  const url = new URL(link);
  return !url.username && !url.password && !url.port ? link : null;
}

export async function publicForm(id: string) {
  if (!eventId.test(id)) return null;
  const db = publicReader();
  const { data, error } = await db.from("events").select("schedule_override").eq("id", id).maybeSingle();
  if (error) throw new Error("Registration unavailable");
  return data && !data.schedule_override ? authorizedForm(db, id) : null;
}

async function present(db: ReturnType<typeof publicReader>, row: Row, now: number, checkForm = true): Promise<PublicEvent> {
  const start = Date.parse(row.starts_at ?? "");
  const event: PublicEvent = {
    id: row.id, slug: row.slug, title: row.title, category: row.category,
    shortDescription: row.short_description, description: row.description,
    posterUrl: row.poster_path ? "/api/events/" + row.id + "/poster?v=" + encodeURIComponent(row.updated_at) : null,
    expiresAt: row.expires_at, posterAlt: row.poster_alt, isFeatured: row.is_featured, isSample: false, managed: true,
    startDateTime: row.starts_at, endDateTime: row.ends_at, venue: row.venue,
    date: Number.isFinite(start) ? date.format(start) : null,
    time: Number.isFinite(start) ? time.format(start) : null,
    participationType: row.participation_type, minimumTeamSize: row.minimum_team_size,
    maximumTeamSize: row.maximum_team_size, eligibility: row.eligibility,
    rules: row.rules, prizes: row.prizes, coordinatorName: row.coordinator_name,
    coordinatorContact: row.coordinator_contact, scheduleOverride: row.schedule_override,
    scheduleChanged: row.schedule_changed, registrationOpensAt: row.registration_opens_at,
    registrationDeadline: row.registration_deadline, registrationRequired: row.registration_required,
    registrationFee: row.registration_fee, feeBasis: row.fee_basis,
    registrationInstructions: row.registration_instructions, registrationStatusOverride: row.registration_status_override,
    registrationUrl: null, registrationStatus: "tba", completed: false, serverNow: now,
  };
  const initial = eventStatus(event, now);
  if (checkForm && !row.schedule_override && initial.registrationStatus === "tba" && (row.registration_status_override === "open" ||
      (!row.registration_status_override && row.registration_opens_at && row.registration_deadline))) {
    event.formEligible = Boolean(await authorizedForm(db, row.id));
  }
  const { registrationStatus, completed } = eventStatus(event, now);
  return { ...event, registrationStatus, completed };
}

function snapshot(rows: Row[], events: PublicEvent[], now: number) {
  let refreshIn = 55000;
  for (const row of rows) {
    for (const value of [row.expires_at, row.registration_opens_at, row.registration_deadline, row.ends_at]) {
      const delta = Date.parse(value ?? "") - now;
      if (delta > 0) refreshIn = Math.min(refreshIn, delta + 150);
    }
  }
  return { events, now, refreshIn };
}

export async function publicCatalogue({ home = false } = {}) {
  const db = publicReader();
  const rows: Row[] = [];
  for (;;) {
    const query = db.from("events").select(columns, { count: "exact" });
    const { data, count, error } = await query
      .order("starts_at", { nullsFirst: false }).order("id").range(rows.length, rows.length + 499);
    if (error || !data || count === null) throw new Error("Events unavailable");
    rows.push(...data);
    if (rows.length === count) break;
    if (!data.length || rows.length > count) throw new Error("Events changed");
  }
  const now = Date.now();
  const events: PublicEvent[] = [];
  for (let i = 0; i < rows.length; i += 6) {
    events.push(...await Promise.all(rows.slice(i, i + 6).map(row => present(db, row, now, !home || row.is_featured))));
  }
  return snapshot(rows, events, now);
}

// Request-local deduplication for metadata and the page.
export const publicDetail = cache(async (slug: string) => {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return null;
  const db = publicReader();
  const { data, error } = await db.from("events").select(columns).eq("slug", slug).maybeSingle<Row>();
  if (error) throw new Error("Event unavailable");
  if (!data) return null;
  const now = Date.now();
  return snapshot([data], [await present(db, data, now)], now);
});

export async function publicPoster(id: string) {
  if (!eventId.test(id)) return null;
  const lookup = await publicReader().from("events").select("poster_path").eq("id", id).maybeSingle();
  return lookup.error ? null : protectedImage("event-posters", lookup.data?.poster_path);
}

export async function publicUpdateImage(id: string) {
  if (!eventId.test(id)) return null;
  const lookup = await publicReader().from("announcements").select("image_path").eq("id", id).maybeSingle();
  return lookup.error ? null : protectedImage("announcement-images", lookup.data?.image_path);
}

async function protectedImage(bucket: "event-posters" | "announcement-images", path: unknown) {
  if (typeof path !== "string" || path.length > 512 ||
      !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.(?:jpe?g|png|webp)$/.test(path)) return null;
  const secret = process.env.SUPABASE_STORAGE_SECRET_KEY;
  if (!secret) return null;
  const storage = createClient(supabaseConfig().url, secret, transport).storage;
  const { data, error } = await storage.from(bucket).download(path);
  return !error && data && data.size && data.size <= posterLimit && posterTypes.includes(data.type) ? data : null;
}
