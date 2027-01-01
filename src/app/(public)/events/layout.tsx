import type { ReactNode } from "react";
import { Container } from "@/components/layout/Container";
import { Footer } from "@/components/layout/Footer";
import { Navigation } from "@/components/layout/Navigation";
import "../home.css";
import "../sections.css";
import "./catalogue.css";

export default function EventsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="festival" id="catalogue">
      <link rel="preload" as="image" href="/images/Still.webp" media="(width > 54rem)" fetchPriority="low" />
      <link rel="preload" as="image" href="/images/Mobile.webp" media="(max-width: 54rem)" fetchPriority="low" />
      <a href="#event-content" className="skip">Skip to event content</a>
      <Navigation page="events" />
      <main id="event-content" tabIndex={-1}>
        <Container className="catalogue">
          {children}
        </Container>
      </main>
      <Footer page="events" />
    </div>
  );
}
