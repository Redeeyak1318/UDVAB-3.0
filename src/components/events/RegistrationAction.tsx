"use client";

import { useState } from "react";
import { ExternalLink } from "lucide-react";
import { registrationState } from "@/lib/events/registration";
import type { PublicEvent } from "@/types/event";
import { eventNow, useEventClock } from "./useEventClock";

export function RegistrationAction({ event, now }: { event: PublicEvent; now: number }) {
  const [demo, setDemo] = useState(false);
  if ((event.managed && event.scheduleOverride) || registrationState(event, now) !== "open") return null;
  if (event.managed) return <a className="button form-action" target="_blank" rel="noopener noreferrer"
    href={"/api/events/" + event.id + "/register"}>
    Register Now <ExternalLink size={17} aria-hidden /><span className="sr-only"> for {event.title} on Google Forms in a new tab</span>
  </a>;
  if (process.env.NODE_ENV === "development" && event.registrationDemo) {
    return <div>
      <button type="button" className="button form-action" onClick={() => setDemo(true)}>Register Now · Demo</button>
      {demo && <p role="status">Preview only. No form opened or data submitted.</p>}
    </div>;
  }
  return event.registrationUrl && <a className="button form-action" target="_blank" rel="noopener noreferrer"
    href={event.registrationUrl} onClick={e => {
      if (registrationState(event, eventNow(event)) !== "open") e.preventDefault();
    }}>
    Register Now <ExternalLink size={17} aria-hidden /><span className="sr-only"> for {event.title} on Google Forms in a new tab</span>
  </a>;
}

export function AnnouncementRegistration({ events, initialNow }: { events: PublicEvent[]; initialNow: number }) {
  const now = useEventClock(events, initialNow);
  const event = events[0];
  return event && registrationState(event, now) === "open"
    ? <RegistrationAction event={event} now={now} /> : <a href="/register">View registrations →</a>;
}
