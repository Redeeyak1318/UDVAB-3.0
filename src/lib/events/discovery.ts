import type { PublicEvent } from "@/types/event";
import { eventStatus } from "./status";

export const sortOptions = {
  default: "Default",
  upcoming: "Upcoming first",
  open: "Registration open first",
  az: "Alphabetical A–Z",
};

export const normalize = (text: string) => text.trim().toLowerCase();

const alphabetical = new Intl.Collator("en-IN", { sensitivity: "base", numeric: true });

export function discover(events: readonly PublicEvent[], now: number, filters: {
  query: string;
  category: string;
  registration: string;
  sort: string;
  savedOnly: boolean;
  saved: ReadonlySet<string>;
}) {
  const words = normalize(filters.query).split(/\s+/);
  const results = events.map((event, index) => {
    const status = eventStatus(event, now);
    const start = Date.parse(event.startDateTime ?? "");
    const upcoming = start >= now && !status.completed ? start : Infinity;
    return { event, index, status, upcoming };
  }).filter(({ event, status }) => {
    if (filters.savedOnly && !filters.saved.has(event.id)) return false;
    if (filters.category && normalize(event.category) !== filters.category) return false;
    if (filters.registration && status.registrationStatus !== filters.registration) return false;
    const text = [event.title, event.category, event.shortDescription, event.description].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  });

  return results.sort((a, b) => {
    let order = 0;
    if (filters.sort === "upcoming" && a.upcoming !== b.upcoming) order = a.upcoming - b.upcoming;
    if (filters.sort === "open") {
      order = Number(b.status.registrationStatus === "open") - Number(a.status.registrationStatus === "open");
    }
    if (filters.sort === "az") order = alphabetical.compare(a.event.title, b.event.title);
    return order || a.index - b.index;
  });
}
