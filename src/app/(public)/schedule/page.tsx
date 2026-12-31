import { connection } from "next/server";
import { Schedule } from "@/components/events/Schedule";
import { Container } from "@/components/layout/Container";
import { Footer } from "@/components/layout/Footer";
import { Navigation } from "@/components/layout/Navigation";
import { getEventCatalogue } from "@/services/events";
import "../home.css";
import "../sections.css";
import "./schedule.css";

export const metadata = { title: "Schedule | UDVAB 3.0" };

export default async function SchedulePage({ searchParams }: PageProps<"/schedule">) {
  await connection();
  const initial = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (Array.isArray(value)) value.forEach(entry => initial.append(key, entry));
    else if (value !== undefined) initial.set(key, value);
  }
  const preview = process.env.NODE_ENV === "development" && initial.get("preview") === "1";
  const { events, now } = await getEventCatalogue({ preview });
  return (
    <div className="festival" id="schedule">
      <a href="#event-search" className="skip">Skip to event search</a>
      <Navigation page="schedule" />
      <main>
        <Container className="programme">
          <Schedule items={events} initialNow={now} initialSearch={initial.toString()} preview={preview} />
        </Container>
      </main>
      <Footer page="schedule" />
    </div>
  );
}
