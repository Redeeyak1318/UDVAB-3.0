import { ArrowUpRight, Bell, Megaphone, Pin } from "lucide-react";
import Image from "next/image";
import { Container } from "@/components/layout/Container";
import { SectionHeading } from "@/components/ui";
import { site } from "@/config/site";
import { registrationNotice } from "@/mocks/home";
import type { PublicNotice } from "@/types/announcement";
import { listPublicEvents } from "@/services/events";
import { Timeline } from "./Timeline";
import Link from "next/link";

export async function FestivalInfo({ notices }: { notices: PublicNotice[] }) {
  const featuredEvents = await listPublicEvents({ featuredOnly: true });
  const [featured, ...more] = notices;
  return (
    <>
      <section id="schedule" className="band schedule">
        <Container>
          <div className="schedule-header">
            <SectionHeading>Schedule</SectionHeading>
            <p className="technical">Sample lineup / All times in IST</p>
            <Link href="/schedule" className="inline-flex min-h-11 items-center gap-2 font-bold hover:underline">Full schedule <ArrowUpRight size={18} aria-hidden /></Link>
          </div>
          <Timeline events={featuredEvents} />
        </Container>
      </section>

      <section id="updates" className="band notices">
        <Container>
          <div className="event-heading">
            <SectionHeading>Updates</SectionHeading>
            <Link href="/updates">All Updates <ArrowUpRight size={18} aria-hidden /></Link>
          </div>
          <div className="notice-list">
            <article>
              <p className="technical"><Pin aria-hidden size={17} /> {featured?.sample && "Sample / "}{featured?.isUrgent ? "Urgent" : "Festival announcements"}</p>
              <h3>{featured ? <Link href={"/updates/" + featured.slug}>{featured.title}</Link> : "No updates yet"}</h3>
              <p>{featured?.excerpt ?? "Check back here for announcements from the organizers."}</p>
              <Megaphone className="notice-icon" aria-hidden strokeWidth={1.2} />
            </article>
            {more.map(update => (
              <article key={update.id}>
                <Bell aria-hidden size={22} />
                <div><h3><Link href={"/updates/" + update.slug}>{update.sample && "Sample · "}{update.title}</Link></h3><p>{update.excerpt}</p></div>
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
          <Link href="/register">View Registrations <ArrowUpRight aria-hidden /></Link>
        </Container>
      </section>
    </>
  );
}
