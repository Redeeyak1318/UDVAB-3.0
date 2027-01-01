import { site } from "@/config/site";
import type { PublicEvent } from "@/types/event";

export type PublicActivity = Pick<PublicEvent, "id" | "title" | "category" | "description" | "venue" |
  "startDateTime" | "endDateTime" | "scheduleOverride" | "scheduleChanged" | "serverNow" |
  "expiresAt" | "registrationOpensAt" | "registrationDeadline"> & { activity: true };
export type ScheduleItem = PublicEvent | PublicActivity;
export function linkedEvent(item: ScheduleItem): item is PublicEvent {
  return !("activity" in item);
}

type Timing = Pick<PublicEvent, "startDateTime" | "endDateTime" | "scheduleOverride">;
const zone = { timeZone: site.timeZone };
const day = new Intl.DateTimeFormat("sv-SE", zone);
const date = new Intl.DateTimeFormat("en-IN", { ...zone, dateStyle: "medium" });
const time = new Intl.DateTimeFormat("en-GB", { ...zone, timeStyle: "short" });

export const dayKey = (instant: number) => day.format(instant);
export const dateLabel = (key: string) => date.format(Date.parse(key + "T00:00:00+05:30"));

function instant(value: string | null) {
  return value && /T\d\d:\d\d.*(?:Z|[+-]\d\d:\d\d)$/i.test(value) ? Date.parse(value) : NaN;
}

function timing(event: Timing, now: number) {
  const start = instant(event.startDateTime);
  const end = instant(event.endDateTime);
  const confirmed = end > start;
  const status = event.scheduleOverride === "cancelled" ? "Cancelled"
    : event.scheduleOverride === "postponed" ? "Postponed"
    : !confirmed ? "Unscheduled"
    : now < start ? "Upcoming" : now < end ? "Live Now" : "Completed";
  return { start, end, status, confirmed };
}

export function isCompleted(event: Timing, now: number) {
  return timing(event, now).status === "Completed";
}

export function slot(event: Timing, now: number) {
  const { start, end, status, confirmed } = timing(event, now);
  const key = Number.isFinite(start) ? dayKey(start) : "";
  return {
    key, start, end, status,
    clock: !key ? "Time TBA" : time.format(start) + " – " +
      (!confirmed ? "TBA" : time.format(end) + (key === dayKey(end) ? "" : " · " + date.format(end))),
  };
}

export function scheduleRows(items: readonly ScheduleItem[], now: number) {
  return items.map(event => ({ event, ...slot(event, now) }))
    .sort((a, b) => (a.key ? a.start : Infinity) - (b.key ? b.start : Infinity));
}

export type ScheduleRow = ReturnType<typeof scheduleRows>[number];
