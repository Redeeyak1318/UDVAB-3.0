"use client";

import { useLayoutEffect } from "react";
import { gsap } from "gsap";

export function HomeMotion() {
  useLayoutEffect(() => {
    const root = document.querySelector<HTMLElement>(".festival");
    if (!root) return;
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      const intro = root.querySelectorAll(".hero-copy h1, .hero-copy p:last-of-type, .explore");
      if (window.scrollY === 0 && !location.hash && !document.hidden) {
        gsap.from(intro, {
          y: 12, stagger: 0.095, duration: 0.59, ease: "power2.out", clearProps: "transform",
        });
      }

      // Observe actual intersections: the WebGL pin can be attached after hydration.
      // No hidden CSS or pre-rendered tween state is required.
      const pending = new Map<Element, gsap.core.Tween>();
      const observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.unobserve(entry.target);
          const tween = pending.get(entry.target);
          pending.delete(entry.target);
          if (!document.hidden && !entry.target.contains(document.activeElement)) tween?.play();
        }
      });

      function reveal(selector: string, children: string, cards = false) {
        const section = root?.querySelector(selector);
        const targets = section?.querySelectorAll(children);
        if (!section || !targets?.length) return;
        const tween = gsap.from(targets, {
          paused: true, immediateRender: false, y: cards ? 24 : 20, opacity: 0,
          duration: cards ? 0.65 : 0.6, stagger: Math.min(0.1, 0.4 / Math.max(1, targets.length - 1)), ease: "power2.out",
          clearProps: "transform,opacity",
        });
        pending.set(section, tween);
        observer.observe(section);
      }

      // The desktop portal owns its card animation. Never fade its live content.
      if (window.matchMedia("(max-width: 54rem)").matches) {
        reveal(".event-heading", "h2");
        reveal("#events .featured-grid", ".event", true);
      }
      reveal(".schedule-header", "h2");
      reveal(".timeline", "li");
      reveal(".notices", "h2, .notice-list article");
      reveal(".about", "h2, p, img");
      reveal(".signup", "h2, p, a");
      reveal(".foot", ".foot-main, .foot-base");
      return () => observer.disconnect();
    }, root);
    return () => media.revert();
  }, []);

  return null;
}
