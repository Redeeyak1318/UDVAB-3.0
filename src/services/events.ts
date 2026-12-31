import "server-only";
import { site } from "@/config/site";
import { eventRecords } from "@/mocks/events";
import { eventStatus } from "@/lib/events/status";
import { formUrl } from "@/lib/events/registration";
import type { FestivalEvent, PublicEvent } from "@/types/event";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: site.timeZone, day: "numeric", month: "short", year: "numeric",
});
const timeFormat = new Intl.DateTimeFormat("en-IN", {
  timeZone: site.timeZone, hour: "numeric", minute: "2-digit", hour12: true,
});

function publicEvent(event: FestivalEvent, now: number): PublicEvent {
  const start = event.startDateTime ? Date.parse(event.startDateTime) : NaN;
  const { completed, registrationStatus } = eventStatus(event, now);
  return {
    serverNow: now,
    id: event.id,
    slug: event.slug,
    title: event.title,
    category: event.category,
    shortDescription: event.shortDescription,
    description: event.description,
    posterUrl: event.posterUrl,
    venue: event.venue,
    participationType: event.participationType,
    minimumTeamSize: event.minimumTeamSize,
    maximumTeamSize: event.maximumTeamSize,
    startDateTime: event.startDateTime,
    endDateTime: event.endDateTime,
    scheduleOverride: event.scheduleOverride,
    scheduleChanged: event.scheduleChanged,
    registrationDeadline: event.registrationDeadline,
    registrationOpensAt: event.registrationOpensAt,
    registrationStatusOverride: event.registrationStatusOverride,
    registrationRequired: event.registrationRequired,
    registrationFee: event.registrationFee,
    feeBasis: event.feeBasis,
    registrationInstructions: event.registrationInstructions,
    registrationDemo: process.env.NODE_ENV === "development" && event.registrationDemo,
    registrationUrl: registrationStatus === "open" || registrationStatus === "coming-soon"
      ? formUrl(event.registrationUrl) : null,
    eligibility: event.eligibility,
    rules: event.rules,
    prizes: event.prizes,
    coordinatorName: event.coordinatorName,
    coordinatorContact: event.coordinatorContact,
    isSample: event.isSample,
    date: Number.isFinite(start) ? dateFormat.format(start) : null,
    time: Number.isFinite(start) ? timeFormat.format(start) : null,
    registrationStatus,
    completed,
  };
}

export async function getEventCatalogue({ featuredOnly = false, preview = false, registrationPreview = false } = {}) {
  const now = Date.now();
  const published = eventRecords.filter(event =>
    event.publicationStatus === "published" && (!featuredOnly || event.isFeatured));
  const records = process.env.NODE_ENV === "development" && registrationPreview
    ? (await import("@/mocks/registration-preview")).previewRegistrations(published, now)
    : process.env.NODE_ENV === "development" && preview
    ? (await import("@/mocks/schedule-preview")).previewSchedule(published, now)
    : published;
  const events = records.map(event => publicEvent(event, now));
  return { events, now };
}

export async function listPublicEvents(options?: { featuredOnly?: boolean }): Promise<PublicEvent[]> {
  return (await getEventCatalogue(options)).events;
}
