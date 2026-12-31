"use client";

import Image from "next/image";
import {
  Component, lazy, Suspense, useCallback, useLayoutEffect, useState, useSyncExternalStore,
  type ReactNode,
} from "react";
import type { HeroSequence } from "@/lib/animation/hero-scroll";

const Laboratory = lazy<typeof import("./Laboratory").default>(async () => {
  // The WebGL2 interface can exist even when hardware acceleration is blocked.
  // Probe before requesting the scene bundle or either model.
  const context = document.createElement("canvas").getContext("webgl2");
  if (!context) return { default: () => null };
  context.getExtension("WEBGL_lose_context")?.loseContext();
  return import("./Laboratory");
});
const desktop = "(width > 54rem) and (prefers-reduced-motion: no-preference)";

function subscribe(notify: () => void) {
  const query = window.matchMedia(desktop);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
}

function eligible() {
  return !!window.WebGL2RenderingContext && window.matchMedia(desktop).matches;
}

class SceneBoundary extends Component<{ children: ReactNode }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function Composition() {
  const [sequence, setSequence] = useState<HeroSequence | null>(null);
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);

  // Own the pin in the DOM tree so it is reverted before the canvas is removed.
  useLayoutEffect(() => {
    if (sequence && !failed) return sequence.connect();
  }, [sequence, failed]);

  if (failed) return null;

  return (
    <div className="lab-frame" data-ready={!!sequence}>
      <Suspense fallback={null}>
        <Laboratory onReady={setSequence} onFailure={fail} />
      </Suspense>
    </div>
  );
}

export function HeroEnvironment() {
  const enabled = useSyncExternalStore(subscribe, eligible, () => false);
  return (
    <div className="environment" aria-hidden="true">
      <picture className="lab-fallback">
        <source media="(max-width: 54rem)" srcSet="/images/Mobile.webp" />
        <Image src="/images/Still.webp" fill alt="" unoptimized loading="eager" fetchPriority="high" />
      </picture>
      {enabled && <SceneBoundary><Composition /></SceneBoundary>}
    </div>
  );
}
