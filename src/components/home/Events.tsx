import Image from "next/image";
import { ArrowRight, CalendarDays, Clock, MapPin, Plus } from "lucide-react";
import { Container } from "@/components/layout/Container";
import { Badge, Divider, SectionHeading } from "@/components/ui";
import { featuredEvents } from "@/mocks/home";

function EventCard({ event }: { event: (typeof featuredEvents)[number] }) {
  const { id, image, category, title, date, time, venue, registration, description } = event;
  return (
    <article id={id} className="event">
      <div className="event-art">
        <Image
          src={image}
          alt=""
          fill
          sizes="(min-width: 1840px) 560px, (min-width: 1024px) calc(31.34vw - 16px), (min-width: 768px) calc(47vw - 12px), 94vw"
        />
      </div>
      <div className="event-body">
        <p className="technical event-category">{category} <span>/</span> Sample event</p>
        <h3>{title}</h3>
        <ul className="grid gap-2">
          <li><CalendarDays aria-hidden />{date ?? "Date to be confirmed"}</li>
          <li><Clock aria-hidden />{time ? `${time} IST` : "Time to be confirmed"}</li>
          <li><MapPin aria-hidden />{venue ?? "Venue to be confirmed"}</li>
        </ul>
        <div className="event-status"><Badge>{registration}</Badge></div>
        <Divider />
        <details>
          <summary>View Details<span className="sr-only"> for {title}</span><Plus aria-hidden /></summary>
          <p className="pb-4 text-secondary">{description}</p>
        </details>
      </div>
    </article>
  );
}

export function FeaturedEvents() {
  return (
    <section id="events">
      <Container>
        <div className="event-heading">
          <SectionHeading>Featured Events</SectionHeading>
          <Divider />
          <a href="#schedule" aria-label="View all events in the schedule">View All <ArrowRight aria-hidden /></a>
        </div>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3 items-start">
          {featuredEvents.map(event => <EventCard key={event.id} event={event} />)}
        </div>
      </Container>
    </section>
  );
}
