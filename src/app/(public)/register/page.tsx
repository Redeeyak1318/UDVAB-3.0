import { connection } from "next/server";
import { Navigation } from "@/components/layout/Navigation";
import { Footer } from "@/components/layout/Footer";
import { Container } from "@/components/layout/Container";
import { RegistrationDirectory } from "@/components/events/RegistrationDirectory";
import { publicCatalogue } from "@/services/public-events";
import { EventRefresh } from "@/components/events/EventRefresh";
import { Retry } from "./Retry";
import "../home.css";
import "../sections.css";
import "./register.css";

export const metadata = { title: "Registration | UDVAB 3.0" };

export default async function RegisterPage({ searchParams }: PageProps<"/register">) {
  await connection();
  const initial = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (Array.isArray(value)) value.forEach(v => initial.append(key, v));
    else if (value !== undefined) initial.set(key, value);
  }
  const snapshot = await publicCatalogue().catch(()=>null);
  return <div className="festival" id="register">
    <a className="skip" href={snapshot ? "#event-search" : "#registration-error"}>Skip to registration search</a>
    <Navigation page="register" />
    <main>
      <Container className="directory">
        <EventRefresh interval={snapshot?.refreshIn ?? 55000} snapshot={snapshot?.now ?? 0} />
        {snapshot ? <RegistrationDirectory items={snapshot.events} initialNow={snapshot.now} initial={initial.toString()} /> :
          <section className="entry-empty" id="registration-error" tabIndex={-1}>
            <h1>Registration</h1><p role="alert">Registration details are temporarily unavailable.</p><Retry />
          </section>}
      </Container>
    </main>
    <Footer page="register" />
  </div>;
}
