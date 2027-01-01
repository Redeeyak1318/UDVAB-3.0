import Link from "next/link";
import { connection } from "next/server";
import { publicNotices } from "@/services/announcements";
import { EventRefresh } from "@/components/events/EventRefresh";
import { Feed } from "@/components/updates/Feed";

export const metadata = { title: "Updates | UDVAB 3.0", description: "Festival notices, registration updates, schedule changes and results." };

export default async function UpdatesPage({ searchParams }: PageProps<"/updates">) {
  await connection();
  const initial = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    if (Array.isArray(value)) value.forEach(v => initial.append(key, v));
    else if (value !== undefined) initial.set(key, value);
  }
  const snapshot = await publicNotices().catch(()=>null);
  return <>
    <EventRefresh interval={snapshot?.refreshIn ?? 55000} snapshot={snapshot?.now ?? 0} />
    {snapshot ? <Feed items={snapshot.items} initial={initial.toString()} /> :
      <section className="news-head"><h1>Updates temporarily unavailable</h1><Link href="/updates">Retry →</Link></section>}
  </>;
}
