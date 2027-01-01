"use client";

import { Fragment } from "react";
import { PublicPoster } from "./PublicPoster";
import { RegistrationAction } from "./RegistrationAction";
import { Bookmark, CalendarPlus, MapPin, RotateCcw } from "lucide-react";
import { IndustrialStripes, Select, TextInput } from "@/components/ui";
import { normalize } from "@/lib/events/discovery";
import { canDownload, downloadCalendar } from "@/lib/events/calendar";
import { dateLabel, dayKey, scheduleRows, linkedEvent, type ScheduleItem, type ScheduleRow } from "@/lib/events/schedule";

import { EventDetailsProvider, EventDetailsTrigger } from "./EventDetails";
import { useCatalogueFilters } from "./useCatalogueFilters";
import { isExpired, useEventClock } from "./useEventClock";
import { useSavedEvents } from "./useSavedEvents";

const currentTime = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", timeStyle: "short" });

function Spotlight({ rows, live = false }: { rows: ScheduleRow[]; live?: boolean }) {
  if (!rows.length) return live ? <p className="technical mt-5">No activities happening now</p> : null;
  return (
    <section className="programme-feature" data-live={live}>
      <h2>{live ? "Live Now" : "Up Next"}</h2>
      {rows.map(({ event, key, clock }) => (
        <div key={event.id}>
          <div>
            <p className="technical">{dateLabel(key)} · {clock}</p>
            <strong>{event.title}</strong> · {event.venue || "Venue TBA"}
          </div>
          {linkedEvent(event) ? <EventDetailsTrigger event={event} /> : <a href={"#slot-" + event.id}>View activity ↓</a>}
        </div>
      ))}
    </section>
  );
}

function Entry({ row, saved, toggle, now }: {
  row: ScheduleRow; now: number; saved: boolean; toggle: (id: string) => void;
}) {
  const { event, clock, status } = row;
  return (
    <li id={"slot-" + event.id} className="programme-entry" data-live={status === "Live Now"}>
      {row.key && <p className="technical">{clock}</p>}
      <article>
        {linkedEvent(event) && <div className="programme-thumb"><PublicPoster event={event} /></div>}
        <div className="programme-info">
          <p className="technical">{event.category}</p>
          <h3>{event.title}</h3>
          {!linkedEvent(event) && event.description && <p className="whitespace-pre-line">{event.description}</p>}
          {(event.venue || (linkedEvent(event) && event.participationType)) && <p>
            {event.venue && <MapPin size={16} aria-hidden />} {[event.venue, linkedEvent(event) && event.participationType].filter(Boolean).join(" · ")}
          </p>}
          <div className="programme-actions">
            {linkedEvent(event) && <>
              <EventDetailsTrigger event={event} />
              <RegistrationAction event={event} now={now} />
            </>}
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

type Props = { items: ScheduleItem[]; initialNow: number; initialSearch: string };

export function Schedule({ items: snapshot, initialNow, initialSearch }: Props) {
  const now = useEventClock(snapshot, initialNow);
  const items = snapshot.filter(item => !isExpired(item, now));
  const { saved, toggle } = useSavedEvents();
  const { day, venue, query, category, savedOnly, change, finishSearch } = useCatalogueFilters(initialSearch);
  const categories = new Map(items.map(event => [normalize(event.category), event.category]));
  const venues = [...new Set(items.flatMap(event => event.venue ? [event.venue] : []))].sort();
  const rows = scheduleRows(items, now);
  const days = [...new Set(rows.map(row => row.key).filter(Boolean))];
  const today = dayKey(now);
  const activeDay = day;
  const activeVenue = venues.includes(venue) ? venue : "";
  const filtered = Boolean(activeDay || activeVenue || query || category || savedOnly);
  const words = normalize(query).split(/\s+/);
  const visible = rows.filter(({ event, key }) => {
    const text = normalize([event.title, event.venue, event.category, event.description,
      linkedEvent(event) && event.shortDescription].filter(Boolean).join(" "));
    return (!savedOnly || saved.has(event.id)) && (!category || normalize(event.category) === category) &&
      (!activeDay || key === activeDay) && (!activeVenue || event.venue === activeVenue) &&
      words.every(word => text.includes(word));
  });
  const groups = new Map<string, ScheduleRow[]>();
  for (const row of visible) {
    const group = groups.get(row.key);
    if (group) group.push(row);
    else groups.set(row.key, [row]);
  }
  const next = visible.find(row => row.status === "Upcoming");
  const savedCount = items.filter(event => saved.has(event.id)).length;

  return (
    <EventDetailsProvider items={items.filter(linkedEvent)}>
      <header className="programme-head">
        <h1>Schedule <IndustrialStripes /></h1>
        <p>Plan your festival day and bookmark the activities you want to attend.</p>
        <p className="technical">All times are in IST</p>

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
        <TextInput id="event-search" type="search" label="Search schedule" placeholder="Name or keyword"
          value={query} onChange={e => change("q", e.target.value)} onBlur={finishSearch}
          onKeyDown={e => { if (e.key === "Enter") finishSearch(); }} />
        <Select label="Category" value={category} onChange={e => change("category", e.target.value)}>
          <option value="">All categories</option>
          {category && !categories.has(category) && <option value={category}>Unavailable category</option>}
          {[...categories].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </Select>
        {venues.length > 0 && <Select label="Venue" value={activeVenue} onChange={e => change("venue", e.target.value)}>
          <option value="">All venues</option>
          {venues.map(name => <option key={name}>{name}</option>)}
        </Select>}
        <button aria-pressed={savedOnly} onClick={() => change("saved", savedOnly ? "" : "1")}>
          <Bookmark size={17} aria-hidden /> Saved ({savedCount})
        </button>
      </div>
      <div className="programme-summary">
        <p className="technical" role="status">{visible.length} {visible.length === 1 ? "item" : "items"}</p>
        {filtered && <button onClick={() => { change("clear"); document.getElementById("event-search")?.focus(); }}>
          <RotateCcw size={16} aria-hidden /> Clear filters
        </button>}
      </div>
      {visible.length > 0 && <Spotlight live rows={visible.filter(row => row.status === "Live Now")} />}
      {next && <Spotlight rows={visible.filter(row => row.status === "Upcoming" && row.start === next.start)} />}
      {!visible.length && <section className="programme-group">
        <h2>{!items.length ? "Schedule coming soon" : savedOnly && !savedCount ? "No saved items yet" : activeDay && !days.includes(activeDay) ? "No activities on this day" : "No matching activities"}</h2>
        <p>{!items.length ? "Check back for the festival lineup." : savedOnly && !savedCount
          ? "Bookmark activities to find them here." : "Try a different keyword or clear the filters."}</p>
      </section>}
      {[...groups].map(([key, group]) => (
        <section key={key} className="programme-group">
          <h2>{key ? dateLabel(key) : "Schedule To Be Announced"}</h2>
          {!key && <p>Dates and times will appear here once confirmed.</p>}
          <ol>
            {group.map((row,index) => <Fragment key={row.event.id}>
              {key === today && row.start > now && (!index || group[index - 1].start <= now) &&
                <li className="technical programme-now">Now · {currentTime.format(now)} IST</li>}
              <Entry now={now} row={row} saved={saved.has(row.event.id)} toggle={toggle} />
            </Fragment>)}
            {key === today && group[group.length - 1].start <= now &&
              <li className="technical programme-now">Now · {currentTime.format(now)} IST</li>}
          </ol>
        </section>
      ))}
    </EventDetailsProvider>
  );
}
