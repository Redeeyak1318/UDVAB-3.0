"use client";

import { useRouter } from "next/navigation";

export default function ScheduleError({ reset }: { reset: () => void }) {
  const router = useRouter();
  return <section className="desk-panel">
    <h1>Schedule unavailable</h1>
    <p role="alert">Could not load the schedule. Check your access and connection.</p>
    <button className="button" onClick={() => { router.refresh(); reset(); }}>Retry</button>
  </section>;
}
