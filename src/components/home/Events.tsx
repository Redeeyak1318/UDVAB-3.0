import Image from "next/image";
import { ArrowRight, CalendarDays, Clock, MapPin, Plus } from "lucide-react";
import { Container } from "@/components/layout/Container";
import { Badge, Divider, SectionHeading } from "@/components/ui";
import { site } from "@/config/site";
import { featuredEvents, registrationNotice, updates } from "@/mocks/home";

function EventCard({ event }: { event: (typeof featuredEvents)[number] }) {
  const { id, image, category, title, date, time, venue, registration, description } = event;
  return (
    <article id={id} className="event">
      <div className="event-art">
        <Image src={image} alt="" fill unoptimized />
      </div>
      <div className="event-body">
        <p className="technical">{category} / Sample event</p>
        <h3>{title}</h3>
        <ul className="grid gap-2">
          <li><CalendarDays aria-hidden />{date ?? "Date to be confirmed"}</li>
          <li><Clock aria-hidden />{time ? `${time} IST` : "Time to be confirmed"}</li>
          <li><MapPin aria-hidden />{venue ?? "Venue to be confirmed"}</li>
        </ul>
        <Badge>{registration}</Badge>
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

export function FestivalInfo() {
  return (
    <Container className="festival-info">
      <section id="schedule">
        <SectionHeading>Schedule</SectionHeading>
        <p>Sample lineup · All times in IST</p>
        {featuredEvents.map(event => (
          <a key={event.id} href={`#${event.id}`}>
            <strong>{event.title}</strong>
            <span>{[event.date, event.time].filter(Boolean).join(" · ") || "To be confirmed"}</span>
            <ArrowRight aria-hidden />
          </a>
        ))}
      </section>
      <section id="updates">
        <SectionHeading>Updates</SectionHeading>
        {updates.map(update => (
          <article key={update.title}>
            <h3 className="font-bold text-xl">{update.title}</h3>
            <p>{update.text}</p>
          </article>
        ))}
      </section>
      <section id="register">
        <SectionHeading>Register</SectionHeading>
        <p>{registrationNotice}</p>
      </section>
      <section id="about">
        <SectionHeading>About UDVAB</SectionHeading>
        <p>UDVAB 3.0 is a technology festival organized by {site.organizer} in Dibrugarh, Assam. It brings students together to build, code and explore engineering through hands-on workshops and competitions.</p>
      </section>
    </Container>
  );
}
