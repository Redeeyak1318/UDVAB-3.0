import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { EventPanel } from "@/components/events/EventDetails";
import { EventRefresh } from "@/components/events/EventRefresh";
import { publicDetail } from "@/services/public-events";
import { EventsFailure } from "../EventsFailure";

async function lookup(params: PageProps<"/events/[slug]">["params"]) {
  await connection();
  const { slug } = await params;
  const result = await publicDetail(slug).catch(() => undefined);
  if (result === null) notFound();
  return result;
}

function canonicalUrl(slug: string) {
  const raw = process.env.NEXT_PUBLIC_SITE_URL || process.env.APP_URL;
  if (!raw || !URL.canParse(raw)) return;
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" ||
      url.search || url.hash || ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return;
  return new URL("/events/" + slug, url);
}

export async function generateMetadata({ params }: PageProps<"/events/[slug]">): Promise<Metadata> {
  const event = (await lookup(params))?.events[0];
  if (!event) return { title: "Event unavailable", robots: { index: false } };
  const title = event.title + " | UDVAB 3.0";
  const description = (event.shortDescription || event.description || event.category).slice(0, 200);
  const url = canonicalUrl(event.slug);
  return {
    title, description, alternates: url ? { canonical: url } : undefined,
    openGraph: { type: "article", title, description, url },
  };
}

export default async function EventPage({ params }: PageProps<"/events/[slug]">) {
  const result = await lookup(params);
  if (!result) return <EventsFailure />;
  return <article className="catalogue-detail">
    <EventRefresh interval={result.refreshIn} snapshot={result.now} />
    <EventPanel event={result.events[0]} opened={result.now} />
  </article>;
}
