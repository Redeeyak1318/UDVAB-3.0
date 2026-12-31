import "server-only";
import { cache } from "react";
import type { Announcement, PublicNotice } from "@/types/announcement";
import { getEventCatalogue } from "./events";

function approvedLink(value: string | null) {
  if (!value || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
}

function publish(records: readonly Announcement[], now: number, sample: boolean,
  events: Awaited<ReturnType<typeof getEventCatalogue>>["events"]) {
  const notices: PublicNotice[] = [];
  for (const { publicationStatus, ...item } of records) {
    if (publicationStatus !== "published" || !item.publishedAt ||
        !(Date.parse(item.publishedAt) <= now) ||
        (item.expiresAt !== null && !(Date.parse(item.expiresAt) > now)) ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(item.slug)) continue;
    const event = events.find(e => e.id === item.relatedEventId);
    if (item.category === "results" && !event) continue;
    notices.push({
      ...item, publishedAt: item.publishedAt, sample,
      updatedAt: item.updatedAt && Date.parse(item.updatedAt) <= now &&
        Date.parse(item.updatedAt) > Date.parse(item.publishedAt) ? item.updatedAt : null,
      isUrgent: item.isUrgent || item.category === "urgent",
      externalUrl: approvedLink(item.externalUrl),
      event: event ? { title: event.title } : null,
    });
  }
  return notices.sort((a, b) => Number(b.isPinned) - Number(a.isPinned) ||
    Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

async function readAnnouncements(): Promise<readonly Announcement[]> {
  if (process.env.NODE_ENV === "development") return (await import("@/mocks/announcements")).samples;
  return [];
}

export const publicNotices = cache(async (): Promise<PublicNotice[]> => {
  const records = await readAnnouncements();
  if (!records.length) return [];
  const { events, now } = await getEventCatalogue();
  return publish(records, now, process.env.NODE_ENV === "development", events);
});

export async function homeNotices() {
  const items = await publicNotices();
  const lead = items.find(item => item.isPinned && item.isUrgent) ?? items[0];
  return lead ? [lead, ...items.filter(item => item !== lead).slice(0, 2)] : [];
}
