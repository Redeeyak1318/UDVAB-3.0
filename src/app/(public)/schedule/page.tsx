import { connection } from "next/server";
import { Schedule } from "@/components/events/Schedule";
import { Container } from "@/components/layout/Container";
import { Footer } from "@/components/layout/Footer";
import { Navigation } from "@/components/layout/Navigation";
import { publicSchedule } from "@/services/public-schedule";
import { EventRefresh } from "@/components/events/EventRefresh";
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
  const data = await publicSchedule().catch(() => null);
  return (
    <div className="festival" id="schedule">
      <a href="#programme" className="skip">Skip to schedule</a>
      <Navigation page="schedule" />
      <main id="programme" tabIndex={-1}>
        <Container className="programme">
          {data && !data.unavailable ? <>
            <EventRefresh interval={data.refreshIn} snapshot={data.now} />
            <Schedule items={data.items} initialNow={data.now} initialSearch={initial.toString()} />
          </> : <section className="programme-head">
            <h1>Schedule temporarily unavailable</h1>
            <p>We couldn’t load the festival schedule. Please try again.</p>
            <a className="button" href={initial.size ? "/schedule?" + initial.toString() : "/schedule"}>Retry</a>
          </section>}
        </Container>
      </main>
      <Footer page="schedule" />
    </div>
  );
}
