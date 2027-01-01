"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { Container } from "@/components/layout/Container";
import { Button, Divider, SectionHeading } from "@/components/ui";
import { EventCard } from "@/components/events/EventCard";
import { EventDetailsProvider } from "@/components/events/EventDetails";
import { EventRefresh } from "@/components/events/EventRefresh";
import { isExpired, useEventClock } from "@/components/events/useEventClock";
import { useSavedEvents } from "@/components/events/useSavedEvents";
import { eventStatus } from "@/lib/events/status";
import type { publicCatalogue } from "@/services/public-events";
import { Timeline } from "./Timeline";

type Snapshot = Awaited<ReturnType<typeof publicCatalogue>>;
const empty: Snapshot["events"] = [];

export function FeaturedEvents({ snapshot }: { snapshot: Snapshot | null }) {
  const router = useRouter();
  const [retrying, retry] = useTransition();
  const { saved, toggle } = useSavedEvents();
  const now = useEventClock(snapshot?.events ?? empty, snapshot?.now ?? 0);
  const featuredEvents = snapshot?.events.filter(event => !isExpired(event, now)) ?? [];
  const hasEvents = featuredEvents.length > 0;

  return <>
    <EventRefresh interval={snapshot?.refreshIn ?? 55000} snapshot={snapshot?.now ?? 0} />
    <section id="events" tabIndex={-1} aria-label="Featured events">
      <Container>
        <div className="event-heading">
          <SectionHeading>Featured Events</SectionHeading>
          <Divider />
          {hasEvents && <Link href="/events" prefetch={false} aria-label="View all events">
            View All <ArrowRight aria-hidden />
          </Link>}
        </div>
        {hasEvents ? (
          <EventDetailsProvider items={featuredEvents}>
            <div className="featured-grid grid gap-6">
              {featuredEvents.map(event => (
                <EventCard key={event.id} event={event}
                  featured={{ status: eventStatus(event, now), saved: saved.has(event.id), toggle }} />
              ))}
            </div>
          </EventDetailsProvider>
        ) : (
          <div className="featured-empty" role="status">
            <p className="technical">{snapshot ? "Featured lineup coming soon" : "Featured events temporarily unavailable"}</p>
            <Link className="button" href="/events" prefetch={false}>View All Events <ArrowRight aria-hidden /></Link>
            {!snapshot && <Button disabled={retrying} onClick={() => retry(() => router.refresh())}>
              {retrying ? "Retrying…" : "Retry"}
            </Button>}
          </div>
        )}
      </Container>
    </section>

    <section id="schedule" className="band schedule">
      <Container>
        <div className="schedule-header">
          <SectionHeading>Schedule</SectionHeading>
          <p className="technical">Featured lineup / All times in IST</p>
          <Link href="/schedule" className="inline-flex min-h-11 items-center gap-2 font-bold hover:underline">Full schedule <ArrowUpRight size={18} aria-hidden /></Link>
        </div>
        {hasEvents ? <Timeline events={featuredEvents} /> : (
          <p className="mt-6">{snapshot ? "Featured event times will appear here." : "Event times are temporarily unavailable."}</p>
        )}
      </Container>
    </section>
  </>;
}
