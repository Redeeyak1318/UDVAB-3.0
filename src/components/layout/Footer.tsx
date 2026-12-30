import { navigation, socialLinks } from "@/config/navigation";
import { site } from "@/config/site";
import { Container } from "./Container";

export function Footer() {
  return (
    <footer className="bg-dark text-paper">
      <Container className="foot">
        <a className="font-display text-4xl" href="#home">UDVAB <span className="text-accent">3.0</span></a>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6">
          {navigation.map(({ id, label }) => <a key={id} href={`#${id}`}>{label}</a>)}
          <a href="#about">About</a>
          {socialLinks.map(({ href, label }) => <a href={href} key={href}>{label}</a>)}
        </nav>
        <p>{site.organizer}<br />Dibrugarh, Assam</p>
      </Container>
    </footer>
  );
}
