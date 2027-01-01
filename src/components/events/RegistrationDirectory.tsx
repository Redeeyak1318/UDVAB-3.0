"use client";

import { useSavedEvents } from "./useSavedEvents";
import { PublicPoster } from "./PublicPoster";
import { AlarmClock, ArrowRight, Info, RotateCcw } from "lucide-react";
import { IndustrialStripes, Select, TextInput } from "@/components/ui";
import { discover, normalize } from "@/lib/events/discovery";
import { feeLabel, participationLabel, registrationTime } from "@/lib/events/registration";
import { registrationLabels, type PublicEvent, type RegistrationStatus } from "@/types/event";
import { EventDetailsProvider, EventDetailsTrigger } from "./EventDetails";
import { RegistrationAction } from "./RegistrationAction";
import { useCatalogueFilters } from "./useCatalogueFilters";
import { isExpired, useEventClock } from "./useEventClock";
import Link from "next/link";

const tabs = [["", "All Events"], ["open", "Open Now"], ["coming-soon", "Opening Soon"]] as const;


function remaining(ms: number) {
  const minutes = Math.ceil(ms / 60000);
  const hours = Math.floor(minutes / 60);
  return ms < 60000 ? "Less than a minute" : [hours && hours + "h", minutes % 60 && minutes % 60 + "m"].filter(Boolean).join(" ");
}

function Row({ event, state, now, saved, toggle }: { event: PublicEvent; state: RegistrationStatus; now: number; saved: boolean; toggle: (id:string)=>void }) {
  const opens = registrationTime(event.registrationOpensAt);
  const walkIn = state === "not-required";
  return <article className="entry-row" data-state={state}>
    <div className="entry-name">
      <div className="entry-poster"><PublicPoster event={event} /></div>
      <div>
        <p className="technical">{event.category}</p>
        <h2><Link href={"/events/"+event.slug} prefetch={false}>{event.title}</Link></h2>
        <p>{participationLabel(event)}</p>
      </div>
    </div>
    <div><p className="technical">Fee</p><strong>{feeLabel(event)}</strong></div>
    <div><p className="technical">{walkIn ? "Participation" : "Deadline"}</p>
      {walkIn ? event.registrationInstructions || "Registration not required" : registrationTime(event.registrationDeadline) || (state==="open" ? "No deadline set" : "To be announced")}
    </div>
    <div>
      <strong className="entry-status">{registrationLabels[state]}</strong>
      {event.scheduleOverride==="postponed" && <p>Event postponed</p>}
      {opens && !walkIn && <p>Opening · {opens}</p>}
      {!walkIn && event.registrationInstructions && <p>{event.registrationInstructions}</p>}
    </div>
    <div className="entry-actions">
      {state === "coming-soon" && <button type="button" disabled>Register Now</button>}
      {state === "open" && <RegistrationAction event={event} now={now} />}
      <EventDetailsTrigger event={event} />
      <button type="button" aria-pressed={saved} aria-label={"Save "+event.title} onClick={()=>toggle(event.id)}>
        {saved ? "Saved" : "Save event"}
      </button>
    </div>
  </article>;
}

type Props = { items: PublicEvent[]; initialNow: number; initial: string };

export function RegistrationDirectory({ items: snapshot, initialNow, initial }: Props) {
  const now = useEventClock(snapshot, initialNow, true);
  const {saved,toggle} = useSavedEvents();
  const items = snapshot.filter(event=>!isExpired(event, now));
  const { query, category, registration, change, finishSearch } = useCatalogueFilters(initial);
  const active = Object.hasOwn(registrationLabels, registration) ? registration : "";
  const categories = new Map(items.map(item => [normalize(item.category), item.category]));
  const matches = discover(items, now, { query, category, registration: "", sort: "default",
    saved, savedOnly: false });
  const visible = matches.filter(row => !active || row.status.registrationStatus === active);
  const deadlines = visible.flatMap(({ event, status }) => {
    const left = Date.parse(event.registrationDeadline ?? "") - now;
    return status.registrationStatus === "open" && left > 0 && left <= 86_400_000 ? [{ event, left }] : [];
  }).sort((a, b) => a.left - b.left);
  const filtered = Boolean(query || category || registration);
  const pending = visible.length > 0 && visible.every(row => row.status.registrationStatus === "tba");
  const empty = !items.length ? "No published events yet" : query || category || (active && active!=="open" && active!=="coming-soon") ? "No matching events"
    : active === "open" ? "No open registrations" : "No upcoming registrations";
  function clear() {
    change("clear");
    document.getElementById("event-search")?.focus({ preventScroll: true });
  }

  return <EventDetailsProvider items={items}>
    <header>
      <h1>Registration <IndustrialStripes /></h1>
      <p>Compare fees, check deadlines and choose an event.</p>
      <p className="entry-note"><Info size={17} aria-hidden /> Registration takes place on Google Forms in a new tab. All times are in IST.</p>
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
      <Select label="Registration status" value={active} onChange={e=>change("registration",e.target.value)}>
        <option value="">All statuses</option>
        {Object.entries(registrationLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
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
    {visible.map(({ event, status }) => <Row key={event.id} saved={saved.has(event.id)} toggle={toggle} event={event} state={status.registrationStatus} now={now} />)}
  </EventDetailsProvider>;
}
