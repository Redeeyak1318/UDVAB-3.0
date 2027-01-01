import { UpdateImage } from "@/components/updates/UpdateImage";
import { EventRefresh } from "@/components/events/EventRefresh";
import { Body } from "@/components/updates/Body";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { publicNotices } from "@/services/announcements";
import { publicDetail } from "@/services/public-events";
import { AnnouncementRegistration } from "@/components/events/RegistrationAction";
import { Byline, Related } from "@/components/updates/Notice";
import { Share } from "@/components/updates/Share";
import Link from "next/link";

async function lookup(params: PageProps<"/updates/[slug]">["params"]) {
  await connection();
  const { slug } = await params;
  const {items,now,refreshIn} = await publicNotices();
  const item = items.find(entry => entry.slug === slug);
  if (!item) notFound();
  return { item, items, now, refreshIn };
}

export async function generateMetadata({ params }: PageProps<"/updates/[slug]">) {
  const { item } = await lookup(params);
  const title = item.title + " | UDVAB 3.0";
  const origin = process.env.NEXT_PUBLIC_SITE_URL;
  const base = origin && URL.canParse(origin) ? new URL(origin) : undefined;
  return {
    metadataBase: base,
    title, description: item.excerpt, alternates: { canonical: "/updates/" + item.slug },
    openGraph: {
      type: "article" as const, title, description: item.excerpt, publishedTime: item.publishedAt,
      url: base ? new URL("/updates/" + item.slug, base) : undefined,
      modifiedTime: item.updatedAt ?? undefined,
      images: item.imageUrl ? [{ url: item.imageUrl, alt: item.imageAlt ?? item.title }] : [],
    },
  };
}

export default async function UpdatePage({ params }: PageProps<"/updates/[slug]">) {
  const { item, items, now, refreshIn } = await lookup(params);
  const detail = item.event ? await publicDetail(item.event.slug) : null;
  const related = (detail?.events ?? []).filter(event => event.id === item.relatedEventId);
  if (item.relatedEventId && !related.length) notFound();
  const recent = items.filter(entry => entry.id !== item.id)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 3);
  return <article className="news-detail">
    <EventRefresh interval={Math.min(refreshIn,detail?.refreshIn ?? 55000)} snapshot={now} />
    <Link href="/updates"><ArrowLeft size={18} aria-hidden /> Back to Updates</Link>
    <Byline item={item} />
    <h1>{item.title}</h1>
    {item.imageUrl && <UpdateImage src={item.imageUrl} alt={item.imageAlt ?? ""} eager />}
    <div className="news-body"><Body text={item.content} /></div>
    <Related item={item} />
    <div className="news-actions">
      {related.length > 0 &&
        <AnnouncementRegistration events={related} initialNow={now} />}
      {item.category !== "registrations" && item.externalUrl && <Link href={item.externalUrl} rel="noopener noreferrer" target="_blank">Additional information ↗</Link>}
      <Share title={item.title} slug={item.slug} detail />
    </div>
    {!!recent.length && <aside>
      <h2>Recent updates</h2>
      {recent.map(entry => <a key={entry.id} href={"/updates/" + entry.slug}>{entry.title} →</a>)}
    </aside>}
  </article>;
}
