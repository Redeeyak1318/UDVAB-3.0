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
import type { publicSchedule } from "@/services/public-schedule";
import { linkedEvent, scheduleRows } from "@/lib/events/schedule";
import { Timeline } from "./Timeline";

type Snapshot = Awaited<ReturnType<typeof publicSchedule>>;
const empty: Snapshot["items"] = [];

export function FeaturedEvents({ snapshot, noticeInterval=55000 }: { snapshot: Snapshot | null; noticeInterval?: number }) {
  const router = useRouter();
  const [retrying, retry] = useTransition();
  const { saved, toggle } = useSavedEvents();
  const now = useEventClock(snapshot?.items ?? empty, snapshot?.now ?? 0);
  const items = snapshot?.items.filter(event => !isExpired(event, now)) ?? [];
  const featuredEvents = items.filter(linkedEvent).filter(event => event.isFeatured);
  const timeline = scheduleRows(items, now);
  const hasEvents = featuredEvents.length > 0;

  return <>
    <EventRefresh interval={Math.min(noticeInterval,snapshot?.refreshIn ?? 55000)} snapshot={snapshot?.now ?? 0} />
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
          <p className="technical">Festival lineup / All times in IST</p>
          <Link href="/schedule" className="inline-flex min-h-11 items-center gap-2 font-bold hover:underline">Full schedule <ArrowUpRight size={18} aria-hidden /></Link>
        </div>
        {snapshot && !snapshot.unavailable && timeline.length ? <Timeline rows={timeline} /> : (
          <p className="mt-6">{snapshot && !snapshot.unavailable ? "Festival times will appear here." : "Event times are temporarily unavailable."}</p>
        )}
      </Container>
    </section>
  </>;
}
