import Image from "next/image";
import { ArrowRight, Pin } from "lucide-react";
import { site } from "@/config/site";
import { categories, type PublicNotice } from "@/types/announcement";
import { Share } from "./Share";

const timestamp = new Intl.DateTimeFormat("en-IN", {
  timeZone: site.timeZone, day: "numeric", month: "short", year: "numeric",
  hour: "2-digit", minute: "2-digit", hour12: true,
});

export function Byline({ item, lead }: { item: PublicNotice; lead?: boolean }) {
  return <div className="news-meta technical">
    {item.sample && <strong>Development sample</strong>}
    {item.isPinned ? <span><Pin size={16} aria-hidden /> Pinned</span> : lead && <span>Featured</span>}
    {item.isUrgent && item.category !== "urgent" && <b>Urgent</b>}
    <b>{categories[item.category]}</b>
    <time dateTime={item.publishedAt}>{timestamp.format(Date.parse(item.publishedAt))} IST</time>
    {item.updatedAt && <time dateTime={item.updatedAt}>Updated {timestamp.format(Date.parse(item.updatedAt))} IST</time>}
  </div>;
}

export function Related({ item }: { item: PublicNotice }) {
  return item.event && <a className="news-related" href={"/events?q=" + encodeURIComponent(item.event.title)}>
    Related event · {item.event.title} <ArrowRight size={16} aria-hidden />
  </a>;
}

export function Notice({ item, lead = false }: { item: PublicNotice; lead?: boolean }) {
  const href = "/updates/" + item.slug;
  return <article className={lead ? "news-lead" : "news-row"}>
    <div>
      <Byline item={item} lead={lead} />
      <h2><a href={href}>{item.title}</a></h2>
      <p>{item.excerpt}</p>
      <Related item={item} />
      <div className="news-actions">
        <a href={href}>{lead ? "Read Update" : "Read More"}<span className="sr-only"> about {item.title}</span> <ArrowRight size={18} aria-hidden /></a>
        <Share title={item.title} slug={item.slug} />
      </div>
    </div>
    {item.imageUrl && <div className="news-photo"><Image src={item.imageUrl} alt={item.imageAlt ?? ""}
      fill sizes={lead ? "(max-width: 720px) 95vw, 42vw" : "(max-width: 720px) 95vw, 280px"} /></div>}
  </article>;
}
