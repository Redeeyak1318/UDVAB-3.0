"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function EventRefresh({ interval, snapshot }: { interval: number; snapshot: number }) {
  const router = useRouter();
  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      router.refresh();
      timer = window.setTimeout(refresh, 55000);
    }
    function restore(e: PageTransitionEvent) {
      if (e.persisted) refresh();
    }
    timer = window.setTimeout(refresh, interval);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", restore);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", restore);
    };
  }, [router, interval, snapshot]);
  return null;
}
