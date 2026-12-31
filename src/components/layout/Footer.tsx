import { navigation, publicHref, socialLinks, type PublicPage } from "@/config/navigation";
import { site } from "@/config/site";
import { Container } from "./Container";
import { IndustrialStripes } from "@/components/ui";
import { ArrowUp, MapPin } from "lucide-react";

export function Footer({ page = "home" }: { page?: PublicPage }) {
  return (
    <footer className="bg-dark text-paper">
      <Container className="foot">
        <div className="foot-main">
          <p className="foot-brand">UDVAB <span className="text-accent">3.0</span></p>
          <nav aria-label="Footer">
            <p className="technical">Explore</p>
            {navigation.map(({ id, label }) => <a key={id} href={publicHref(id, page)}>{label}</a>)}
            <a href={publicHref("about", page)}>About</a>
            <a href={publicHref("register", page)}>Register</a>
          </nav>
          <div>
            <p className="technical">Organized by</p>
            <p className="organizer-name">{site.organizer}</p>
            <p className="flex items-center gap-2"><MapPin size={17} aria-hidden />Dibrugarh, Assam</p>
            {socialLinks.map(({ href, label }) => <a href={href} key={href}>{label}</a>)}
          </div>
        </div>
        <div className="foot-base">
          <IndustrialStripes />
          <a href={page === "events" ? "#catalogue" : "#" + page} className="technical">Back to top <ArrowUp size={18} aria-hidden /></a>
        </div>
      </Container>
    </footer>
  );
}
