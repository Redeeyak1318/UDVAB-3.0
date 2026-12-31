"use client";

import Image from "next/image";
import { AlarmClock, ArrowRight, Info, RotateCcw } from "lucide-react";
import { IndustrialStripes, Select, TextInput } from "@/components/ui";
import { discover, normalize } from "@/lib/events/discovery";
import { feeLabel, registrationTime } from "@/lib/events/registration";
import { registrationLabels, type PublicEvent, type RegistrationStatus } from "@/types/event";
import { EventDetailsProvider, EventDetailsTrigger } from "./EventDetails";
import { RegistrationAction } from "./RegistrationAction";
import { useCatalogueFilters } from "./useCatalogueFilters";
import { useEventClock } from "./useEventClock";
import Link from "next/link";

const tabs = [["", "All Events"], ["open", "Open Now"], ["coming-soon", "Opening Soon"]] as const;
const noBookmarks = new Set<string>();

function remaining(ms: number) {
  const minutes = Math.ceil(ms / 60000);
  const hours = Math.floor(minutes / 60);
  return ms < 60000 ? "Less than a minute" : [hours && hours + "h", minutes % 60 && minutes % 60 + "m"].filter(Boolean).join(" ");
}

function format(event: PublicEvent) {
  const { participationType, minimumTeamSize: min, maximumTeamSize: max } = event;
  if (!participationType) return "Format TBA";
  if (participationType === "Individual") return participationType;
  const size = min && max ? min === max ? min : min + "–" + max : min ? min + "+" : max ? "up to " + max : null;
  return size ? participationType + " · " + size + " per team" : participationType;
}

function Row({ event, state, now }: { event: PublicEvent; state: RegistrationStatus; now: number }) {
  const opens = state === "coming-soon" && registrationTime(event.registrationOpensAt);
  const walkIn = state === "not-required";
  return <article className="entry-row" data-state={state}>
    <div className="entry-name">
      {event.posterUrl && <Image width={160} height={90} sizes="96px" src={event.posterUrl} alt="" />}
      <div>
        <p className="technical">{event.isSample && "Sample / "}{event.category}</p>
        <h2>{event.title}</h2>
        <p>{format(event)}</p>
      </div>
    </div>
    <div><p className="technical">Fee</p><strong>{feeLabel(event)}</strong></div>
    <div><p className="technical">{walkIn ? "Participation" : "Deadline"}</p>
      {walkIn ? event.registrationInstructions || "Walk in at the venue" : registrationTime(event.registrationDeadline) || "To be announced"}
    </div>
    <div>
      <strong className="entry-status">{state === "tba" ? "Registration details coming soon" : registrationLabels[state]}</strong>
      {opens && <p>Opens {opens}</p>}
      {!walkIn && event.registrationInstructions && <p>{event.registrationInstructions}</p>}
    </div>
    <div className="entry-actions">
      {state === "coming-soon" && <button type="button" disabled>Register Now</button>}
      {state === "open" && <RegistrationAction event={event} now={now} />}
      <EventDetailsTrigger event={event} />
    </div>
  </article>;
}

type Props = { items: PublicEvent[]; initialNow: number; initial: string; preview: boolean };

export function RegistrationDirectory({ items, initialNow, initial, preview }: Props) {
  const now = useEventClock(items, initialNow, true);
  const { query, category, registration, change, finishSearch } = useCatalogueFilters(initial);
  const active = tabs.find(([key]) => key === registration)?.[0] ?? "";
  const categories = new Map(items.map(item => [normalize(item.category), item.category]));
  const matches = discover(items, now, { query, category, registration: "", sort: "default",
    saved: noBookmarks, savedOnly: false });
  const visible = matches.filter(row => !active || row.status.registrationStatus === active);
  const deadlines = visible.flatMap(({ event, status }) => {
    const left = Date.parse(event.registrationDeadline ?? "") - now;
    return status.registrationStatus === "open" && left > 0 && left <= 86_400_000 ? [{ event, left }] : [];
  }).sort((a, b) => a.left - b.left);
  const filtered = Boolean(query || category || registration);
  const pending = visible.length > 0 && visible.every(row => row.status.registrationStatus === "tba");
  const empty = !items.length ? "No published events yet" : query || category ? "No matching events"
    : active === "open" ? "No open registrations" : "No upcoming registrations";
  function clear() {
    change("clear");
    document.getElementById("event-search")?.focus({ preventScroll: true });
  }

  return <EventDetailsProvider>
    <header>
      <h1>Registration <IndustrialStripes /></h1>
      <p>Compare fees, check deadlines and choose an event.</p>
      <p className="entry-note"><Info size={17} aria-hidden /> Registration takes place on Google Forms in a new tab. All times are in IST.</p>
      {preview && <strong className="entry-demo technical">Development preview · Sample fees and times · Demo buttons only</strong>}
    </header>
    <div className="entry-filters">
      <div role="group" aria-label="Registration availability" className="entry-tabs">
        {tabs.map(([key, label]) => <button type="button" key={key} aria-pressed={key === active}
          onClick={() => change("registration", key)}>{label}
          <span className="technical">{matches.filter(row => !key || row.status.registrationStatus === key).length}</span>
        </button>)}
      </div>
      <TextInput type="search" id="event-search" label="Search events" placeholder="Name or keyword"
        value={query} onChange={e => change("q", e.target.value)} onBlur={finishSearch}
        onKeyDown={e => { if (e.key === "Enter") finishSearch(); }} />
      <Select label="Category" value={category} onChange={e => change("category", e.target.value)}>
        <option value="">All categories</option>
        {[...categories].map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        {category && !categories.has(category) && <option value={category}>Unknown category</option>}
      </Select>
    </div>
    <div className="entry-summary">
      <p role="status" className="technical">{visible.length} {visible.length === 1 ? "event" : "events"}</p>
      {filtered && <button onClick={clear}><RotateCcw size={16} aria-hidden /> Clear filters</button>}
    </div>
    {!!deadlines.length && <aside className="entry-alert" aria-label="Closing within 24 hours">
      {deadlines.map(({ event, left }) => <div key={event.id}>
        <AlarmClock aria-hidden /><strong>{event.title}</strong>
        <span className="technical">Closes in {remaining(left)}</span>
        <RegistrationAction event={event} now={now} />
      </div>)}
    </aside>}
    {(pending || !visible.length) && <section className="entry-empty">
      <h2>{pending ? "No registrations available yet" : empty}</h2>
      <p>{pending ? "Opening times and forms will appear here once confirmed."
        : !items.length ? "Check Updates for event announcements." : query || category
          ? "Try a different keyword or category." : "View all events to check other registration options."}</p>
      {filtered && <button onClick={clear}>Show all events <ArrowRight size={16} aria-hidden /></button>}
      <Link href="/updates">View updates <ArrowRight size={16} aria-hidden /></Link>
    </section>}
    {visible.map(({ event, status }) => <Row key={event.id} event={event} state={status.registrationStatus} now={now} />)}
  </EventDetailsProvider>;
}
