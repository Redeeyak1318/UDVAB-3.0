"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

export default function UpdatesError({reset}:{reset:()=>void}) {
  const router = useRouter();
  return <section className="news-empty">
    <h1>Updates temporarily unavailable</h1>
    <p role="alert">We couldn’t load the latest festival notices.</p>
    <button onClick={()=>{router.refresh();reset();}}>Try again</button> · <Link href="/updates">All updates</Link>
  </section>;
}
