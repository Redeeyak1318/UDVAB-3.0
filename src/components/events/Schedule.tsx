"use client";

import Image from "next/image";
import { Bookmark, CalendarPlus, MapPin, RotateCcw } from "lucide-react";
import { IndustrialStripes, Select, TextInput } from "@/components/ui";
import { discover, normalize } from "@/lib/events/discovery";
import { canDownload, downloadCalendar } from "@/lib/events/calendar";
import { dateLabel, dayKey, scheduleRows, type ScheduleRow } from "@/lib/events/schedule";
import type { PublicEvent } from "@/types/event";
import { EventDetailsProvider, EventDetailsTrigger } from "./EventDetails";
import { useCatalogueFilters } from "./useCatalogueFilters";
import { useEventClock } from "./useEventClock";
import { useSavedEvents } from "./useSavedEvents";

function Spotlight({ rows, live = false }: { rows: ScheduleRow[]; live?: boolean }) {
  if (!rows.length) return null;
  return (
    <section className="programme-feature" data-live={live}>
      <h2>{live ? "Live Now" : "Up Next"}</h2>
      {rows.map(({ event, key, clock }) => (
        <div key={event.id}>
          <div>
            <p className="technical">{event.isSample && "Sample / "}{dateLabel(key)} · {clock}</p>
            <strong>{event.title}</strong> · {event.venue || "Venue TBA"}
          </div>
          <EventDetailsTrigger event={event} />
        </div>
      ))}
    </section>
  );
}

function Entry({ row, saved, toggle }: {
  row: ScheduleRow; saved: boolean; toggle: (id: string) => void;
}) {
  const { event, clock, status } = row;
  return (
    <li id={"slot-" + event.id} className="programme-entry" data-live={status === "Live Now"}>
      {row.key && <p className="technical">{clock}</p>}
      <article>
        {event.posterUrl && <div className="programme-thumb">
          <Image src={event.posterUrl} width={320} height={180}
            sizes="(max-width: 42rem) 86vw, 160px" alt="" />
        </div>}
        <div className="programme-info">
          <p className="technical">{event.isSample && "Sample / "}{event.category}</p>
          <h3>{event.title}</h3>
          {(event.venue || event.participationType) && <p>
            {event.venue && <MapPin size={16} aria-hidden />} {[event.venue, event.participationType].filter(Boolean).join(" · ")}
          </p>}
          <div className="programme-actions">
            <EventDetailsTrigger event={event} />
            {canDownload(row) && <button onClick={() => downloadCalendar(row)}>
              <CalendarPlus size={18} aria-hidden /> Add to Calendar<span className="sr-only"> for {event.title}</span>
            </button>}
          </div>
        </div>
        <div className="programme-state">
          {(row.key || event.scheduleOverride) && <span className="technical" data-status={status}>{status}</span>}
          {event.scheduleChanged && <span className="technical">Schedule changed</span>}
          <button aria-label={"Bookmark " + event.title} aria-pressed={saved} onClick={() => toggle(event.id)}>
            <Bookmark size={20} fill={saved ? "currentColor" : "none"} aria-hidden />
          </button>
        </div>
      </article>
    </li>
  );
}

type Props = { items: PublicEvent[]; initialNow: number; initialSearch: string; preview: boolean };

export function Schedule({ items, initialNow, initialSearch, preview }: Props) {
  const now = useEventClock(items, initialNow);
  const { saved, toggle } = useSavedEvents();
  const { day, venue, query, category, savedOnly, change, finishSearch } = useCatalogueFilters(initialSearch);
  const categories = new Map(items.map(event => [normalize(event.category), event.category]));
  const venues = [...new Set(items.flatMap(event => event.venue ? [event.venue] : []))].sort();
  const rows = scheduleRows(items, now);
  const days = [...new Set(rows.map(row => row.key).filter(Boolean))];
  const today = dayKey(now);
  const activeDay = days.includes(day) ? day : "";
  const activeVenue = venues.includes(venue) ? venue : "";
  const filtered = Boolean(activeDay || activeVenue || query || category || savedOnly);
  const matches = new Set(discover(items, now, {
    query, category, savedOnly, saved, registration: "", sort: "default",
  }).map(match => match.event.id));
  const visible = rows.filter(row => matches.has(row.event.id) &&
    (!activeDay || row.key === activeDay) && (!activeVenue || row.event.venue === activeVenue));
  const groups = new Map<string, ScheduleRow[]>();
  for (const row of visible) {
    const group = groups.get(row.key);
    if (group) group.push(row);
    else groups.set(row.key, [row]);
  }
  const next = visible.find(row => row.status === "Upcoming");
  const savedCount = items.filter(event => saved.has(event.id)).length;

  return (
    <EventDetailsProvider>
      <header className="programme-head">
        <h1>Schedule <IndustrialStripes /></h1>
        <p>Plan your festival day and bookmark the events you want to attend.</p>
        <p className="technical">All times are in IST</p>
        {preview && <strong className="technical">DEVELOPMENT PREVIEW · Demonstration schedule only</strong>}
      </header>
      {days.length > 0 && <div className="programme-days" role="group" aria-label="Festival day">
        <button aria-pressed={!activeDay} onClick={() => change("day")}>All Days</button>
        {days.map((key, index) => (
          <button key={key} aria-pressed={key === activeDay} aria-current={key === today ? "date" : undefined}
            onClick={() => change("day", key)}>
            Day {String(index + 1).padStart(2, "0")}{key === today && " · Today"}
            <span className="technical">{dateLabel(key)}</span>
          </button>
        ))}
      </div>}
      <div className="programme-controls" role="search" aria-label="Schedule">
        <TextInput id="event-search" type="search" label="Search events" placeholder="Name or keyword"
          value={query} onChange={e => change("q", e.target.value)} onBlur={finishSearch}
          onKeyDown={e => { if (e.key === "Enter") finishSearch(); }} />
        <Select label="Category" value={category} onChange={e => change("category", e.target.value)}>
          <option value="">All categories</option>
          {[...categories].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select>
        {venues.length > 0 && <Select label="Venue" value={activeVenue} onChange={e => change("venue", e.target.value)}>
          <option value="">All venues</option>
          {venues.map(name => <option key={name}>{name}</option>)}
        </Select>}
        <button aria-pressed={savedOnly} onClick={() => change("saved", savedOnly ? "" : "1")}>
          <Bookmark size={17} aria-hidden /> Saved Events ({savedCount})
        </button>
      </div>
      <div className="programme-summary">
        <p className="technical" role="status">{visible.length} {visible.length === 1 ? "event" : "events"}</p>
        {filtered && <button onClick={() => { change("clear"); document.getElementById("event-search")?.focus(); }}>
          <RotateCcw size={16} aria-hidden /> Clear filters
        </button>}
      </div>
      <Spotlight live rows={visible.filter(row => row.status === "Live Now")} />
      {next && <Spotlight rows={visible.filter(row => row.status === "Upcoming" && row.start === next.start)} />}
      {!visible.length && <section className="programme-group">
        <h2>{!items.length ? "Schedule To Be Announced" : savedOnly && !savedCount ? "No saved events yet" : "No matching events"}</h2>
        <p>{!items.length ? "Check back for the festival lineup." : savedOnly && !savedCount
          ? "Bookmark events to find them here." : "Try a different keyword or clear the filters."}</p>
      </section>}
      {[...groups].map(([key, group]) => (
        <section key={key} className="programme-group">
          <h2>{key ? dateLabel(key) : "Schedule To Be Announced"}</h2>
          {!key && <p>Dates and times will appear here once confirmed.</p>}
          <ol>
            {group.map(row => <Entry key={row.event.id} row={row} saved={saved.has(row.event.id)} toggle={toggle} />)}
          </ol>
        </section>
      ))}
    </EventDetailsProvider>
  );
}
