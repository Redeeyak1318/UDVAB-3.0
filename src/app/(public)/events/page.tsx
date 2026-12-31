import { connection } from "next/server";
import { EventCatalogue } from "@/components/events/EventCatalogue";
import { Container } from "@/components/layout/Container";
import { Footer } from "@/components/layout/Footer";
import { Navigation } from "@/components/layout/Navigation";
import { getEventCatalogue } from "@/services/events";
import "../home.css";
import "../sections.css";
import "./catalogue.css";

export const metadata = { title: "All Events | UDVAB 3.0" };

export default async function EventsPage({ searchParams }: PageProps<"/events">) {
  await connection();
  const initial = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (Array.isArray(value)) value.forEach(entry => initial.append(key, entry));
    else if (value !== undefined) initial.set(key, value);
  }
  const { events, now } = await getEventCatalogue();

  return (
    <div className="festival" id="catalogue">
      <link rel="preload" as="image" href="/images/Still.webp" media="(width > 54rem)" fetchPriority="low" />
      <link rel="preload" as="image" href="/images/Mobile.webp" media="(max-width: 54rem)" fetchPriority="low" />
      <a href="#event-search" className="skip">Skip to event search</a>
      <Navigation page="events" />
      <main>
        <Container className="catalogue">
          <EventCatalogue items={events} initialNow={now} initialSearch={initial.toString()} />
        </Container>
      </main>
      <Footer page="events" />
    </div>
  );
}
