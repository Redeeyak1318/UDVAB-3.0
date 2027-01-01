import type { EventSummary } from "./management";
import { displayTime, effectivePublication } from "./management";
import { slot } from "./schedule";

export type Source = "event" | "activity";
export type Entry = Pick<EventSummary, "id" | "title" | "starts_at" | "ends_at" | "venue" |
  "schedule_override" | "publication_status" | "published_at" | "expires_at" | "updated_at"> & {
  source: Source; activity_type: string; description: string | null; schedule_changed: boolean;
  registration_opens_at: string | null; registration_deadline: string | null;
};
export type SaveResult = {
  review?: string;
  message: string; saved?: boolean; errors?: Record<string,string>; warnings?: string[];
};

export function describe(item: Entry, now: number) {
  const publication = effectivePublication(item, now);
  const time = slot({ startDateTime: item.starts_at, endDateTime: item.ends_at,
    scheduleOverride: item.schedule_override }, now);
  const incomplete = !item.venue?.trim() || !time.key || !(time.end > time.start);
  let next = publication.nextChange;
  for (const boundary of [time.start, time.end]) {
    if (boundary > now && (next === null || boundary < next)) next = boundary;
  }
  const state = incomplete && !item.schedule_override ? "Unscheduled" :
    time.status === "Live Now" ? (publication.effective === "published" ? "Happening now" : "In progress · private") : time.status;
  return { item, ...time, ...publication, incomplete, state, next };
}

export const venueKey = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

type Proposal = Pick<Entry, "starts_at" | "ends_at" | "venue"> & {
  schedule_override: string | null; publication_status: string | null | undefined;
  registration_opens_at?: string | null; registration_deadline?: string | null;
};

// Called only with the staff-authorized projection. Endpoints are half-open.
export function scheduleWarnings(items: Entry[], timing: Proposal, source: Source, id: string | null) {
  const warnings: string[] = [];
  const start = Date.parse(timing.starts_at ?? ""), end = Date.parse(timing.ends_at ?? "");
  if (!timing.schedule_override && timing.publication_status !== "archived" && timing.venue && start < end) {
    const place = venueKey(timing.venue);
    for (const item of items) {
      if ((item.source === source && item.id === id) || item.schedule_override || item.publication_status === "archived" ||
          !item.venue || venueKey(item.venue) !== place) continue;
      if (Date.parse(item.starts_at ?? "") < end && Date.parse(item.ends_at ?? "") > start) {
        warnings.push(item.title + " · " + displayTime(item.starts_at) + " – " + displayTime(item.ends_at) + " · " + item.venue);
      }
    }
  }
  if (source === "event" && timing.publication_status !== "archived") {
    for (const [label,value] of [["Registration opens",timing.registration_opens_at],["Registration deadline",timing.registration_deadline]]) {
      if (value && (!timing.starts_at || Date.parse(value) >= start)) {
        warnings.push(label + " · " + displayTime(value) + ". Check against the new start. Confirm the registration window before proceeding.");
      }
    }
  }
  return warnings;
}
