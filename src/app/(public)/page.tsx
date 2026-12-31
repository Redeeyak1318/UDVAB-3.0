import { Navigation } from "@/components/layout/Navigation";
import { HomeMotion } from "@/components/home/HomeMotion";
import { Footer } from "@/components/layout/Footer";
import { Hero, Announcement } from "@/components/home/Hero";
import { FeaturedEvents } from "@/components/home/Events";
import { FestivalInfo } from "@/components/home/FestivalInfo";
import { RefreshNotices } from "@/components/updates/Refresh";
import { homeNotices } from "@/services/announcements";
import { connection } from "next/server";
import "./home.css";
import "./sections.css";

export default async function Home() {
  await connection();
  const notices = await homeNotices();
  return (
    <div className="festival" id="home">
      <a className="skip" href="#events">Skip to events</a>
      <Navigation />
      <main>
        <div className="hero-track"><Hero /></div>
        <Announcement notice={notices[0]} />
        <FeaturedEvents />
        <FestivalInfo notices={notices} />
      </main>
      <Footer />
      <HomeMotion />
      <RefreshNotices />
    </div>
  );
}
