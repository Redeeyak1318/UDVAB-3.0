import { ArrowDown, ArrowRight, Megaphone } from "lucide-react";
import { Container } from "@/components/layout/Container";
import { IndustrialStripes } from "@/components/ui";
import type { PublicNotice } from "@/types/announcement";
import { HeroEnvironment } from "@/components/scene/HeroEnvironment";
import Link from "next/link";

export function Hero() {
  return (
    <section className="hero" aria-labelledby="festival-title">
      <div className="hero-copy">
        <p className="mobile-organizer">Dibrugarh University Student Branch</p>
        <h1 id="festival-title">UDVAB <span>3.0</span></h1>
        <p>Engineering the impossible<span>.</span></p>
        <div className="markings" aria-hidden><IndustrialStripes /><IndustrialStripes /></div>
      </div>
      <div className="stage">
        <HeroEnvironment />
        <a href="#events" className="explore">Explore Events <ArrowDown aria-hidden /></a>
      </div>
    </section>
  );
}

export function Announcement({ notice, failed }: { notice?: PublicNotice; failed?: boolean }) {
  return (
    <aside className="bg-dark text-paper" aria-label="Latest announcement">
      <Container className="bulletin">
        <Megaphone aria-hidden className="text-accent" strokeWidth={1.6} />
        <strong>Latest update</strong>
        <p>{notice ? <a className="bulletin-title" href={"/updates/" + notice.slug}>
          {notice.isUrgent && "Urgent · "}{notice.title}
        </a> : failed ? "Updates temporarily unavailable." : "Festival announcements will appear here."}</p>
        <Link href="/updates" aria-label="All updates"><span>All Updates</span> <ArrowRight aria-hidden /></Link>
      </Container>
    </aside>
  );
}
