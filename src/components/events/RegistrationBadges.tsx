"use client";

import { useMemo } from "react";
import { Badge } from "@/components/ui";
import { eventStatus } from "@/lib/events/status";
import { registrationLabels, type PublicEvent } from "@/types/event";
import { useEventClock } from "./useEventClock";

export function RegistrationBadges({ event }: { event: PublicEvent }) {
  const events = useMemo(() => [event], [event]);
  const now = useEventClock(events, event.serverNow);
  const { registrationStatus, completed } = eventStatus(event, now);
  return <div className="event-status flex flex-wrap gap-2" data-registration={registrationStatus}>
    <Badge>{registrationLabels[registrationStatus]}</Badge>
    {completed && <Badge>Completed</Badge>}
  </div>;
}
