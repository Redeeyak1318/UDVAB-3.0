import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, MapPin } from "lucide-react";
import { Container } from "@/components/layout/Container";
import { IndustrialStripes } from "@/components/ui";
import { site } from "@/config/site";
import styles from "./preview.module.css";

export function FestivalPreview() {
  return (
    <div className={styles.shell}>
      <header className="border-b border-line bg-paper">
        <Container className={styles.bar}>
          <div className={styles.organizer}>
            <strong>IEEE</strong>
            <span>Dibrugarh University<br />Student Branch</span>
          </div>
          <span className={`technical ${styles.status}`}>Coming soon</span>
        </Container>
      </header>
      <main className={styles.lab}>
        <div className={styles.title}>
          <h1>
            <Image
              src="/branding/wordmark.svg"
              alt={site.title}
              width={438}
              height={100}
              loading="eager"
              unoptimized
            />
          </h1>
          <p>Engineering the impossible.</p>
        </div>
      </main>
      <footer className="bg-dark text-paper">
        <Container className={`${styles.bar} technical`}>
          <span className="flex items-center gap-3"><IndustrialStripes />Technology fest</span>
          {process.env.NODE_ENV === "development" && (
            <Link className="inline-flex min-h-11 items-center gap-1 hover:underline" href="/design-system">
              Design system <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          )}
          <span className="hidden items-center gap-2 sm:flex">
            <MapPin size={16} className="text-accent" aria-hidden="true" />Dibrugarh, Assam
          </span>
        </Container>
      </footer>
    </div>
  );
}
