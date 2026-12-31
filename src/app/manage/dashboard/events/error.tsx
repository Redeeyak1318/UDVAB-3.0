"use client";

import { useRouter } from "next/navigation";
import { PanelState } from "@/components/dashboard/States";

export default function EventError({ reset }: { reset: () => void }) {
  const router = useRouter();
  return <section className="desk-panel"><h1>Events</h1>
    <PanelState error="Could not load event data. Check your connection and permissions.">No data</PanelState>
    <button className="button" onClick={() => { router.refresh(); reset(); }}>Retry</button>
  </section>;
}
