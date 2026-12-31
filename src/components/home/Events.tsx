import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/layout/Container";
import { Divider, SectionHeading } from "@/components/ui";
import { EventCard } from "@/components/events/EventCard";
import { EventDetailsProvider } from "@/components/events/EventDetails";
import { listPublicEvents } from "@/services/events";

export async function FeaturedEvents() {
  const featuredEvents = await listPublicEvents({ featuredOnly: true });
  return (
    <section id="events">
      <Container>
        <div className="event-heading">
          <SectionHeading>Featured Events</SectionHeading>
          <Divider />
          <Link href="/events" aria-label="View all events">View All <ArrowRight aria-hidden /></Link>
        </div>
        <EventDetailsProvider>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {featuredEvents.map(event => <EventCard key={event.id} event={event} />)}
          </div>
        </EventDetailsProvider>
      </Container>
    </section>
  );
}
