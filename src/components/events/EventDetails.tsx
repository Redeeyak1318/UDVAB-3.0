"use client";

import { createContext, useContext, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PublicPoster } from "./PublicPoster";
import Link from "next/link";
import Image from "next/image";
import { ArrowUpRight, Bookmark, X } from "lucide-react";
import { registrationLabels, type PublicEvent } from "@/types/event";
import { eventStatus } from "@/lib/events/status";
import { feeLabel, registrationTime } from "@/lib/events/registration";
import { RegistrationAction } from "./RegistrationAction";
import { useSavedEvents } from "./useSavedEvents";
import { eventNow, isExpired, useEventClock } from "./useEventClock";
import "./event-details.css";

type Selection = { event: PublicEvent; trigger: HTMLElement; opened: number };
const OpenEvent = createContext<((selection: Selection) => void) | null>(null);

export function EventDetailsTrigger({ event }: { event: PublicEvent }) {
  const open = useContext(OpenEvent);
  if (event.managed) return (
    <Link className="event-trigger" href={"/events/" + event.slug} prefetch={false} aria-haspopup="dialog"
      onClick={e => {
        if (!open || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        open({ event, trigger: e.currentTarget, opened: eventNow(event) });
      }}>
      View Details<span className="sr-only"> for {event.title}</span><ArrowUpRight aria-hidden />
    </Link>
  );
  return (
    <button type="button" className="event-trigger" aria-haspopup="dialog"
      onClick={e => open?.({ event, trigger: e.currentTarget, opened: eventNow(event) })}>
      View Details<span className="sr-only"> for {event.title}</span><ArrowUpRight aria-hidden />
    </button>
  );
}

export function EventDetailsProvider({ children, items }: { children: ReactNode; items?: readonly PublicEvent[] }) {
  const [selection, setSelection] = useState<Selection | null>(null);
  const current = items ? items.find(item => item.id === selection?.event.id) : selection?.event;
  return (
    <OpenEvent.Provider value={setSelection}>
      {children}
      {selection && current && createPortal(
        <EventDetails selection={{ ...selection, event: current }} dismiss={() => setSelection(null)} />, document.body
      )}
    </OpenEvent.Provider>
  );
}

function EventDetails({ selection, dismiss }: { selection: Selection; dismiss: () => void }) {
  const { event, trigger, opened } = selection;
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const panel = dialog.current;
    if (!panel) return;
    const root = document.documentElement;
    const { overflow, scrollbarGutter } = root.style;
    if (window.innerWidth > root.clientWidth) root.style.scrollbarGutter = "stable";
    root.style.overflow = "hidden";
    // Native modal semantics make everything outside the dialog inert.
    panel.showModal();
    return () => {
      panel.close();
      root.style.overflow = overflow;
      root.style.scrollbarGutter = scrollbarGutter;
      const target = trigger.isConnected ? trigger : document.getElementById("event-search") ?? document.getElementById("events");
      target?.focus({ preventScroll: true });
    };
  }, [trigger]);

  return (
    <dialog ref={dialog} className="event-dialog" aria-labelledby="details-title"
      onCancel={e => { e.preventDefault(); dismiss(); }}
      onClick={e => { if (e.target === e.currentTarget) dismiss(); }}
      onKeyDown={e => {
        if (e.key !== "Tab") return;
        const controls = e.currentTarget.querySelectorAll<HTMLElement>("button, a[href]");
        const first = controls[0], last = controls[controls.length - 1];
        if (document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        }
      }}>
      <EventPanel event={event} opened={opened} dismiss={dismiss} />
    </dialog>
  );
}

export function EventPanel({ event, opened, dismiss }: { event: PublicEvent; opened: number; dismiss?: () => void }) {
  const events = useMemo(() => [event], [event]);
  const now = useEventClock(events, opened);
  const status = eventStatus(event, now);
  const { saved, toggle } = useSavedEvents();
  const selected = saved.has(event.id);
  const min = event.minimumTeamSize, max = event.maximumTeamSize;
  const size = min && max ? min === max ? min : `${min}–${max}` : min ? `At least ${min}` : max ? `Up to ${max}` : null;

  if (isExpired(event, now)) return <div className="details-copy" role="status">
    <h2 id="details-title">Event unavailable</h2>
    {dismiss ? <button type="button" onClick={dismiss}>Close</button> :
      <Link href="/events" prefetch={false}>Back to Events</Link>}
  </div>;
  const Heading = dismiss ? "h2" : "h1";
  return (
      <div className="details-panel">
        <header>
          <span className="technical">{event.category}{event.isFeatured && " / Featured"}{event.isSample && " / Sample event"}</span>
          {dismiss ? <button type="button" aria-label="Close event details" onClick={dismiss}><X aria-hidden /></button> :
            <Link href="/events" prefetch={false}>← All events</Link>}
        </header>
        <div className="details-scroll" tabIndex={0} role="region" aria-label="Event information">
          {event.managed ? <div className="details-cover">
            <PublicPoster event={event} loading={dismiss ? "lazy" : "eager"} />
          </div> : event.posterUrl && <div className="details-cover">
            <Image src={event.posterUrl} alt="" fill sizes="(max-width: 900px) 100vw, 900px" />
          </div>}
          <div className="details-copy">
            <Heading id="details-title">{event.title}</Heading>
            {event.managed && dismiss && <Link className="underline" prefetch={false} href={"/events/" + event.slug}>Open shareable event page ↗</Link>}
            {event.scheduleOverride && <p className="technical">Event {event.scheduleOverride}</p>}
            <p className="technical">{event.managed && status.registrationStatus === "not-required" ? "Registration not required" : status.label}{status.closing && ` / ${status.closing}`}</p>
            <p className={event.managed ? "whitespace-pre-line" : undefined}>{event.description || event.shortDescription}</p>
            <dl>
              <div><dt>Date</dt><dd>{event.date || "Pending"}</dd></div>
              <div><dt>Time</dt><dd>{event.time ? event.time + " IST" : "Pending"}</dd></div>
              {event.managed && event.endDateTime && <div><dt>Ends</dt><dd>{registrationTime(event.endDateTime)}</dd></div>}
              <div><dt>Venue</dt><dd>{event.venue || "Pending"}</dd></div>
              <div><dt>Participation</dt><dd>{event.participationType || "Pending"}</dd></div>
              {size && <div><dt>Team size</dt><dd>{size}</dd></div>}
              {event.managed && status.completed && <div><dt>Registration</dt><dd>{registrationLabels[status.registrationStatus]}</dd></div>}
              <div><dt>Fee</dt><dd>{feeLabel(event)}</dd></div>
              {(event.managed || status.registrationStatus === "coming-soon") && registrationTime(event.registrationOpensAt) &&
                <div><dt>Opens</dt><dd>{registrationTime(event.registrationOpensAt)}</dd></div>}
              {registrationTime(event.registrationDeadline) &&
                <div><dt>Deadline</dt><dd>{registrationTime(event.registrationDeadline)}</dd></div>}
              {event.registrationInstructions && <div><dt>Instructions</dt><dd>{event.registrationInstructions}</dd></div>}
            </dl>
            {event.eligibility && <section><h3>Eligibility</h3><p>{event.eligibility}</p></section>}
            {(["rules", "prizes"] as const).map(key => event[key]?.length ? (
              <section key={key}>
                <h3>{key === "rules" ? "Rules" : "Prizes"}</h3>
                <ul>{event[key].map((line, i) => <li key={i}>{line}</li>)}</ul>
              </section>
            ) : null)}
            {(event.coordinatorName || event.coordinatorContact) && (
              <section><h3>Coordinator</h3>
                <p>{[event.coordinatorName, event.coordinatorContact].filter(Boolean).join(" · ")}</p>
              </section>
            )}
          </div>
        </div>
        <footer>
          <button type="button" aria-pressed={selected} onClick={() => toggle(event.id)}>
            <Bookmark size={18} fill={selected ? "currentColor" : "none"} aria-hidden />
            {selected ? "Unsave event" : "Save event"}
          </button>
          <RegistrationAction event={event} now={now} />
        </footer>
      </div>
  );
}
