import Link from "next/link";
import { IndustrialStripes } from "@/components/ui";

export default function EventUnavailable() {
  return <section className="catalogue-empty">
    <h1>Event unavailable <IndustrialStripes /></h1>
    <p>This event isn’t available at this address.</p>
    <Link className="button" href="/events" prefetch={false}>Back to Events</Link>
  </section>;
}
