import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { smooth } from "./walkthrough";
import { exitHandoff } from "./exit-handoff";

export type HeroSequence = {
  connect: () => () => void;
};

export function connectHeroScroll(canvas: HTMLCanvasElement, seek: (progress: number) => void) {
  const hero = canvas.closest<HTMLElement>(".hero");
  const copy = hero?.querySelector<HTMLElement>(".hero-copy");
  const explore = hero?.querySelector<HTMLElement>(".explore");
  const navbar = hero?.closest(".festival")?.querySelector<HTMLElement>(".topbar");
  const track = hero?.closest<HTMLElement>(".hero-track");
  const strip = track?.nextElementSibling;
  const grid = strip?.nextElementSibling?.querySelector<HTMLElement>(".wrap");
  if (!hero || !copy || !explore || !navbar || !track || !(strip instanceof HTMLElement) || !grid) return () => {};

  gsap.registerPlugin(ScrollTrigger);
  const navbarHeight = () => navbar.getBoundingClientRect().height;

  // A native anchor jump can finish before the models load. Preserve the
  // position of the content below the hero when pin spacing changes.
  function capturePosition(element: Element | null) {
    if (!element?.isConnected) return () => {};
    const top = element.getBoundingClientRect().top;
    return () => {
      if (!element.isConnected) return;
      const delta = element.getBoundingClientRect().top - top;
      if (Math.abs(delta) > 0.5) window.scrollBy({ top: delta, behavior: "instant" });
    };
  }

  const alreadyPast = hero.getBoundingClientRect().bottom <= navbarHeight() + 1;
  const restorePosition = capturePosition(strip.nextElementSibling);
  const handoff = exitHandoff(track, hero, navbar, strip, grid);
  let lastProgress = -1;
  const playhead = { value: 0 };
  const cards = grid.querySelectorAll<HTMLElement>(".featured-grid > .event:nth-child(-n+3)");
  const context = gsap.context(() => {
    const timeline = gsap.timeline({ paused: true });
    timeline.to(playhead, { value: 1, ease: "none", duration: 1 });
    // A small lift only. The portal must always contain real, visible cards.
    if (cards.length) timeline.fromTo(cards, { y: 16 }, {
      y: 0, duration: 0.095, stagger: 0.012, ease: "power2.out", immediateRender: false,
    }, 0.815);

    function paint(physical: number) {
      const p = playhead.value;
      handoff.update(p, physical);
      if (lastProgress === p) return;
      lastProgress = p;
      const fade = smooth(0.4, 0.48, p);
      hero!.style.setProperty("--copy-opacity", String(1 - fade));
      hero!.style.setProperty("--copy-offset", `${-60 * fade}px`);
      explore!.inert = fade === 1;
      explore!.style.visibility = fade === 1 ? "hidden" : "";
      seek(p);
    }

    function settle(self: ScrollTrigger) {
      // Native anchors, history restores and fast scrolls can skip the pin.
      self.getTween()?.progress(1);
      timeline.progress(self.progress, true);
      paint(self.progress);
    }

    const trigger = ScrollTrigger.create({
      trigger: hero,
      animation: timeline,
      scrub: 0.68,
      start: () => `top ${navbarHeight()}px`,
      end: () => `+=${handoff.measure()}`,
      pin: true,
      pinSpacing: false,
      onUpdate: self => paint(self.progress),
      onRefresh: settle,
      onLeave: settle,
      onLeaveBack: settle,
    });
    timeline.eventCallback("onUpdate", () => paint(trigger.progress));
    if (alreadyPast) {
      restorePosition();
      trigger.update();
    }
    settle(trigger);
  }, hero);

  return () => {
    // Mid-pin, retain the hero itself when switching to a static fallback.
    const restore = capturePosition(lastProgress >= 0.98 ? strip : hero);
    context.revert();
    handoff.dispose();
    hero.style.removeProperty("--copy-opacity");
    hero.style.removeProperty("--copy-offset");
    explore.style.removeProperty("visibility");
    explore.inert = false;
    restore();
  };
}
