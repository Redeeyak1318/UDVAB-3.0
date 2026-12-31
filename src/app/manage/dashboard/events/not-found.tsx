import Link from "next/link";
import { root } from "@/lib/events/management";

export default function MissingEvent() {
  return <section className="desk-panel"><h1>Event unavailable</h1><Link href={root}>Back to events</Link></section>;
}
