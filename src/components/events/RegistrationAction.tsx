"use client";

import { ExternalLink } from "lucide-react";
import { registrationState } from "@/lib/events/registration";
import type { PublicEvent } from "@/types/event";
import { useEventClock } from "./useEventClock";

export function RegistrationAction({ event, now }: { event: PublicEvent; now: number }) {
  if (!event.managed || registrationState(event, now) !== "open") return null;
  return <a className="button form-action" target="_blank" rel="noopener noreferrer"
    href={"/api/events/" + event.id + "/register"}>
    Register Now <ExternalLink size={17} aria-hidden /><span className="sr-only"> for {event.title} on Google Forms in a new tab</span>
  </a>;
}

export function AnnouncementRegistration({ events, initialNow }: { events: PublicEvent[]; initialNow: number }) {
  const now = useEventClock(events, initialNow);
  const event = events[0];
  return event && registrationState(event, now) === "open"
    ? <RegistrationAction event={event} now={now} /> : null;
}
