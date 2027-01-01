import type { FestivalEvent, RegistrationStatus } from "@/types/event";
import { registrationTime } from "./registration";

export const publications = ["draft", "scheduled", "published", "archived"] as const;
export type Publication = typeof publications[number];
export const root = "/manage/dashboard/events";
export const posterLimit = 5 * 1024 * 1024;
export const posterTypes = ["image/jpeg", "image/png", "image/webp"];
export const eventId = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export type EventSummary = {
  id: string; title: string; slug: string; category: string; venue: string | null;
  poster_path: string | null; poster_alt: string | null; is_featured: boolean;
  starts_at: string | null; ends_at: string | null; schedule_override: "postponed" | "cancelled" | null;
  registration_required: boolean | null; registration_status_override: RegistrationStatus | null;
  registration_opens_at: string | null; registration_deadline: string | null;
  publication_status: Publication; published_at: string | null; expires_at: string | null; updated_at: string;
};

export function posterSource(event: EventSummary | null) {
  return event?.poster_path ? root + "/" + event.id + "/poster?v=" + encodeURIComponent(event.updated_at) : null;
}

export type OrganizerEvent = EventSummary & {
  short_description: string; description: string | null; schedule_changed: boolean;
  participation_type: FestivalEvent["participationType"];
  minimum_team_size: number | null; maximum_team_size: number | null;
  eligibility: string | null; rules: string[] | null; prizes: string[] | null;
  registration_fee: number | null; fee_basis: "participant" | "team" | null;
  registration_instructions: string | null; coordinator_name: string | null; coordinator_contact: string | null;
};

export const effectivePublications = [...publications, "expired", "private"] as const;
export const publicationLabels = { draft: "Draft", published: "Published", archived: "Archived", scheduled: "Scheduled", expired: "Expired", private: "Private" };

export function nextRegistrationChange(
  event: Pick<EventSummary, "registration_opens_at" | "registration_deadline" | "ends_at">,
  now: number, next: number | null,
) {
  for (const value of [event.registration_opens_at, event.registration_deadline, event.ends_at]) {
    const time = Date.parse(value ?? "");
    if (time > now && (next === null || time < next)) next = time;
  }
  return next;
}
type PublicationState = {
  effective: typeof effectivePublications[number];
  visibility: string;
  nextChange: number | null;
};
export type ManagedRow = EventSummary & PublicationState & { registration: RegistrationStatus };
export type Outcome = { review?: string; message: string; warnings?: string[]; errors?: Record<string, string>; saved?: string; cleanup?: boolean };

export function effectivePublication(
  event: Pick<EventSummary, "publication_status" | "published_at" | "expires_at">, now: number,
): PublicationState {
  const state = event.publication_status;
  if (state === "draft" || state === "archived") {
    return { effective: state, visibility: "Private", nextChange: null };
  }
  const release = Date.parse(event.published_at ?? "");
  const expiry = event.expires_at === null ? Infinity : Date.parse(event.expires_at);
  if (expiry <= now) return { effective: "expired", visibility: "Not visible", nextChange: null };
  if (!Number.isFinite(release) || Number.isNaN(expiry)) {
    return { effective: "private", visibility: "Invalid publication window", nextChange: null };
  }
  if (release > now) {
    return { effective: "scheduled", visibility: "Awaiting release", nextChange: Math.min(release, expiry) };
  }
  return { effective: "published", visibility: "Visible", nextChange: Number.isFinite(expiry) ? expiry : null };
}

export function fieldTime(iso?: string | null) {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "";
  return new Date(Date.parse(iso) + 330 * 60000).toISOString().slice(0, 19);
}

export function displayTime(iso?: string | null) {
  return registrationTime(iso) ?? "To be announced";
}

export function slugify(title: string) {
  return title.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").slice(0, 100).replace(/^-|-$/g, "");
}

export function uniqueSlug(base: string, taken: Set<string>) {
  if (!base) return "";
  let slug = base;
  for (let i = 2; taken.has(slug); i++) slug = base + "-" + i;
  return slug;
}
