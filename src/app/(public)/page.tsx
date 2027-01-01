import { Navigation } from "@/components/layout/Navigation";
import { HomeMotion } from "@/components/home/HomeMotion";
import { Footer } from "@/components/layout/Footer";
import { Hero, Announcement } from "@/components/home/Hero";
import { FeaturedEvents } from "@/components/home/Events";
import { FestivalInfo } from "@/components/home/FestivalInfo";
import { publicSchedule } from "@/services/public-schedule";
import { homeNotices } from "@/services/announcements";
import { connection } from "next/server";
import "./home.css";
import "./sections.css";

export default async function Home() {
  await connection();
  const [notices, featured] = await Promise.all([
    homeNotices(),
    publicSchedule(true).catch(() => null),
  ]);
  return (
    <div className="festival" id="home">
      <a className="skip" href="#events">Skip to events</a>
      <Navigation />
      <main>
        <div className="hero-track"><Hero /></div>
        <Announcement notice={notices?.items[0]} failed={!notices} />
        <FeaturedEvents snapshot={featured} noticeInterval={notices?.refreshIn} />
        <FestivalInfo notices={notices?.items ?? []} failed={!notices} />
      </main>
      <Footer />
      <HomeMotion />
    </div>
  );
}
