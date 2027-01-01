import Link from "next/link";
import { updatesRoot as root } from "@/lib/updates";

export default function MissingUpdate() {
  return <section className="desk-panel"><h1>Update unavailable</h1><Link href={root}>Back to updates</Link></section>;
}
