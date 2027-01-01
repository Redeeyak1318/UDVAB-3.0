"use client";

import { useState } from "react";
import { Megaphone, Search } from "lucide-react";
import { IndustrialStripes } from "@/components/ui";
import { useCatalogueFilters } from "@/components/events/useCatalogueFilters";
import { categories, type PublicNotice } from "@/types/announcement";
import { Notice } from "./Notice";
import Link from "next/link";

const tabs = [["", "All Updates"], ...Object.entries(categories)];
const pageSize = 4;
function matches(item: PublicNotice, key: string) {
  return !key || (key === "urgent" ? item.isUrgent : item.category === key);
}

export function Feed({ items, initial }: { items: PublicNotice[]; initial: string }) {
  const { query, category, change, finishSearch } = useCatalogueFilters(initial);
  const active = Object.hasOwn(categories, category) ? category : "";
  const words = query.trim().toLowerCase().split(/\s+/);
  const found = items.filter(item => {
    const text = [item.title, item.excerpt, item.content, item.event?.title].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  });
  const results = found.filter(item => matches(item, active));
  const lead = results[0];

  return <>
    <header className="news-head">
      <div>
        <h1>Updates <IndustrialStripes /></h1>
        <p>Festival announcements, schedule changes and competition results.</p>
      </div>
      <label>
        <span className="sr-only">Search updates by keyword or event</span>
        <Search aria-hidden />
        <input id="news-search" type="search" placeholder="Search updates" value={query}
          onChange={e => change("q", e.target.value)} onBlur={finishSearch}
          onKeyDown={e => { if (e.key === "Enter") finishSearch(); }} />
      </label>
    </header>
    <div className="news-tabs" role="group" aria-label="Update category">
      {tabs.map(([key, label]) => <button key={key} aria-pressed={active === key}
        onClick={() => change("category", key)}>{label} <span className="technical">{found.filter(item => matches(item, key)).length}</span></button>)}
    </div>
    <div className="news-count">
      <span role="status" className="technical">{results.length} {results.length === 1 ? "update" : "updates"}</span>
      {(query || category) && <button onClick={() => {
        change("clear");
        document.getElementById("news-search")?.focus();
      }}>Clear filters</button>}
    </div>
    {lead ? <>
      <Notice key={lead.id} item={lead} lead />
      <More key={JSON.stringify([query, active])} items={results.filter(item => item !== lead)} />
    </> : <section className="news-empty">
      <Megaphone size={36} aria-hidden />
      <h2>{items.length ? active && !query.trim() ? "No updates in this category" : "No matching updates" : "No updates yet"}</h2>
      <p>{items.length ? "Try a different keyword or clear the filters." : "The organizers will post festival news here. Explore the event lineup in the meantime."}</p>
      {!items.length && <Link href="/events">Explore events →</Link>}
    </section>}
  </>;
}

function More({ items }: { items: PublicNotice[] }) {
  const [limit, setLimit] = useState(pageSize);
  return <>
    {items.slice(0, limit).map(item => <Notice key={item.id} item={item} />)}
    {limit < items.length && <button className="news-more" onClick={() => setLimit(limit + pageSize)}>Load More</button>}
  </>;
}
