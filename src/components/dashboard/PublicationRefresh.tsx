"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function PublicationRefresh({ at, serverNow }: { at: number | null; serverNow: number }) {
  const router = useRouter();
  useEffect(() => {
    if (at === null) return;
    // The workspace already refreshes on tab return. Only wake for the next boundary.
    const delay = Math.max(0, at - serverNow) + 100;
    if (delay > 2_147_483_647) return; // Re-evaluated on the regular workspace refresh.
    const timer = window.setTimeout(() => {
      if (!document.hidden) router.refresh();
    }, delay);
    return () => window.clearTimeout(timer);
  }, [at, serverNow, router]);
  return null;
}
