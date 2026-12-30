import { Navigation } from "@/components/layout/Navigation";
import { Footer } from "@/components/layout/Footer";
import { Hero, Announcement } from "@/components/home/Hero";
import { FeaturedEvents, FestivalInfo } from "@/components/home/Events";
import "./home.css";

export default function Home() {
  return (
    <div className="festival" id="home">
      <a className="skip" href="#events">Skip to events</a>
      <Navigation />
      <main>
        <Hero />
        <Announcement />
        <FeaturedEvents />
        <FestivalInfo />
      </main>
      <Footer />
    </div>
  );
}
