import { Navigation } from "@/components/layout/Navigation";
import { HomeMotion } from "@/components/home/HomeMotion";
import { Footer } from "@/components/layout/Footer";
import { Hero, Announcement } from "@/components/home/Hero";
import { FeaturedEvents } from "@/components/home/Events";
import { FestivalInfo } from "@/components/home/FestivalInfo";
import "./home.css";
import "./sections.css";

export default function Home() {
  return (
    <div className="festival" id="home">
      <a className="skip" href="#events">Skip to events</a>
      <Navigation />
      <main>
        <div className="hero-track"><Hero /></div>
        <Announcement />
        <FeaturedEvents />
        <FestivalInfo />
      </main>
      <Footer />
      <HomeMotion />
    </div>
  );
}
