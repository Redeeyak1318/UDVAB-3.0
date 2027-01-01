import { ArrowUpRight, Bell, Megaphone, Pin } from "lucide-react";
import Image from "next/image";
import { Container } from "@/components/layout/Container";
import { SectionHeading } from "@/components/ui";
import { site } from "@/config/site";
import { registrationNotice } from "@/mocks/home";
import type { PublicNotice } from "@/types/announcement";
import Link from "next/link";

export function FestivalInfo({ notices, failed }: { notices: PublicNotice[]; failed?: boolean }) {
  const [featured, ...more] = notices;
  return (
    <>
      <section id="updates" className="band notices">
        <Container>
          <div className="event-heading">
            <SectionHeading>Updates</SectionHeading>
            <Link href="/updates">All Updates <ArrowUpRight size={18} aria-hidden /></Link>
          </div>
          <div className="notice-list">
            <article>
              <p className="technical">{featured?.isPinned && <><Pin aria-hidden size={17} /> Pinned / </>}{featured?.isUrgent ? "Urgent" : "Festival announcements"}</p>
              <h3>{featured ? <Link href={"/updates/" + featured.slug}>{featured.title}</Link> : failed ? "Updates temporarily unavailable" : "No updates yet"}</h3>
              <p>{featured?.excerpt ?? "Check back here for announcements from the organizers."}</p>
              <Megaphone className="notice-icon" aria-hidden strokeWidth={1.2} />
            </article>
            {more.map(update => (
              <article key={update.id}>
                <Bell aria-hidden size={22} />
                <div><h3><Link href={"/updates/" + update.slug}>{update.isPinned && "Pinned · "}{update.isUrgent && "Urgent · "}{update.title}</Link></h3><p>{update.excerpt}</p></div>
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
