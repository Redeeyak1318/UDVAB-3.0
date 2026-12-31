import type { ReactNode } from "react";
import { Container } from "@/components/layout/Container";
import { Navigation } from "@/components/layout/Navigation";
import { Footer } from "@/components/layout/Footer";
import { RefreshNotices } from "@/components/updates/Refresh";
import "../home.css";
import "../sections.css";
import "./updates.css";

export default function UpdatesLayout({ children }: { children: ReactNode }) {
  return <div className="festival" id="updates">
    <a className="skip" href="#news">Skip to updates</a>
    <Navigation page="updates" />
    <main id="news"><Container className="news">{children}</Container></main>
    <Footer page="updates" />
    <RefreshNotices />
  </div>;
}
