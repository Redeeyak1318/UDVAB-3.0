import Link from "next/link";
import { EventRefresh } from "@/components/events/EventRefresh";

export default function MissingUpdate() {
  return <section className="news-empty">
    <EventRefresh interval={55000} snapshot={0} />
    <h1>Update unavailable</h1>
    <p>This update is unavailable or no longer public.</p>
    <Link href="/updates">Back to Updates →</Link>
  </section>;
}
