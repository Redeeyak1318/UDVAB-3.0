"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button, IndustrialStripes } from "@/components/ui";

export function EventsFailure() {
  const router = useRouter();
  const [busy, start] = useTransition();
  return <section className="catalogue-empty" role="status">
    <h1>Events temporarily unavailable <IndustrialStripes /></h1>
    <p>We couldn’t load the latest event information. Please try again.</p>
    <Button disabled={busy} onClick={() => start(() => router.refresh())}>{busy ? "Retrying…" : "Retry"}</Button>
  </section>;
}
