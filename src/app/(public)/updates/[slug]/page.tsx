import Image from "next/image";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowLeft } from "lucide-react";
import { publicNotices } from "@/services/announcements";
import { getEventCatalogue } from "@/services/events";
import { AnnouncementRegistration } from "@/components/events/RegistrationAction";
import { Byline, Related } from "@/components/updates/Notice";
import { Share } from "@/components/updates/Share";
import Link from "next/link";

async function lookup(params: PageProps<"/updates/[slug]">["params"]) {
  await connection();
  const { slug } = await params;
  const items = await publicNotices();
  const item = items.find(entry => entry.slug === slug);
  if (!item) notFound();
  return { item, items };
}

export async function generateMetadata({ params }: PageProps<"/updates/[slug]">) {
  const { item } = await lookup(params);
  const title = (item.sample ? "Sample · " : "") + item.title + " | UDVAB 3.0";
  const origin = process.env.NEXT_PUBLIC_SITE_URL;
  const base = origin && URL.canParse(origin) ? new URL(origin) : undefined;
  return {
    metadataBase: base,
    title, description: item.excerpt, robots: item.sample ? { index: false } : undefined,
    openGraph: {
      type: "article" as const, title, description: item.excerpt, publishedTime: item.publishedAt,
      url: base ? new URL("/updates/" + item.slug, base) : undefined,
      modifiedTime: item.updatedAt ?? undefined,
      images: item.imageUrl ? [{ url: item.imageUrl, alt: item.imageAlt ?? item.title }] : [],
    },
  };
}

export default async function UpdatePage({ params }: PageProps<"/updates/[slug]">) {
  const { item, items } = await lookup(params);
  const { events, now } = await getEventCatalogue();
  const related = events.filter(event => event.id === item.relatedEventId);
  const recent = items.filter(entry => entry.id !== item.id)
    .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, 3);
  return <article className="news-detail">
    <Link href="/updates"><ArrowLeft size={18} aria-hidden /> Back to Updates</Link>
    <Byline item={item} />
    <h1>{item.title}</h1>
    {item.imageUrl && <Image src={item.imageUrl} alt={item.imageAlt ?? ""} width={1600} height={900} sizes="95vw" />}
    <div className="news-body">{item.content}</div>
    <Related item={item} />
    <div className="news-actions">
      {(item.category === "registrations" || related.length > 0) &&
        <AnnouncementRegistration events={related} initialNow={now} />}
      {item.category !== "registrations" && item.externalUrl && <Link href={item.externalUrl} rel="noopener noreferrer" target="_blank">Additional information ↗</Link>}
      <Share title={item.title} slug={item.slug} detail />
    </div>
    {!!recent.length && <aside>
      <h2>Recent updates</h2>
      {recent.map(entry => <a key={entry.id} href={"/updates/" + entry.slug}>{entry.sample && "Sample · "}{entry.title} →</a>)}
    </aside>}
  </article>;
}
