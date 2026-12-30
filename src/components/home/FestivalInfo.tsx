import { ArrowUpRight, Bell, Megaphone, Pin } from "lucide-react";
import Image from "next/image";
import { Container } from "@/components/layout/Container";
import { SectionHeading } from "@/components/ui";
import { site } from "@/config/site";
import { featuredEvents, registrationNotice, updates } from "@/mocks/home";
import { Timeline } from "./Timeline";

export function FestivalInfo() {
  const [featured, ...more] = updates;
  return (
    <>
      <section id="schedule" className="band schedule">
        <Container>
          <div className="schedule-header">
            <SectionHeading>Schedule</SectionHeading>
            <p className="technical">Sample lineup / All times in IST</p>
          </div>
          <Timeline events={featuredEvents} />
        </Container>
      </section>

      <section id="updates" className="band notices">
        <Container>
          <SectionHeading>Updates</SectionHeading>
          <div className="notice-list">
            <article>
              <p className="technical"><Pin aria-hidden size={17} /> Featured announcement</p>
              <h3>{featured.title}</h3>
              <p>{featured.text}</p>
              <Megaphone className="notice-icon" aria-hidden strokeWidth={1.2} />
            </article>
            {more.map(update => (
              <article key={update.title}>
                <Bell aria-hidden size={22} />
                <div><h3>{update.title}</h3><p>{update.text}</p></div>
              </article>
            ))}
          </div>
        </Container>
      </section>

      <section id="about" className="band about">
        <Container>
          <div>
            <SectionHeading>About UDVAB</SectionHeading>
            <p>UDVAB 3.0 is a technology festival organized by {site.organizer} in Dibrugarh, Assam. It brings students together to build, code and explore engineering through hands-on workshops and competitions.</p>
          </div>
          <Image src="/images/arm-blueprint.svg" alt="" width={640} height={360} unoptimized />
        </Container>
      </section>

      <section id="register" className="band signup">
        <Container>
          <div>
            <h2>Registration</h2>
            <p>{registrationNotice}</p>
          </div>
          <a href="#events">Explore Events <ArrowUpRight aria-hidden /></a>
        </Container>
      </section>
    </>
  );
}
