import { connection } from "next/server";
import { Navigation } from "@/components/layout/Navigation";
import { Footer } from "@/components/layout/Footer";
import { Container } from "@/components/layout/Container";
import { RegistrationDirectory } from "@/components/events/RegistrationDirectory";
import { getEventCatalogue } from "@/services/events";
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
  const preview = process.env.NODE_ENV === "development" && initial.get("preview") === "1";
  const { events, now } = await getEventCatalogue({ registrationPreview: preview });
  return <div className="festival" id="register">
    <a className="skip" href="#event-search">Skip to registration search</a>
    <Navigation page="register" />
    <main>
      <Container className="directory">
        <RegistrationDirectory items={events} initialNow={now} initial={initial.toString()} preview={preview} />
      </Container>
    </main>
    <Footer page="register" />
  </div>;
}
