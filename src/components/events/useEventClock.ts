import { useEffect, useState } from "react";
import type { ScheduleItem } from "@/lib/events/schedule";

// Keep the server epoch for each snapshot, including when a dialog opens later.
const anchors = new WeakMap<ScheduleItem, number>();

export function eventNow(event: ScheduleItem) {
  const anchor = anchors.get(event);
  return anchor === undefined ? event.serverNow : Math.floor(anchor + performance.now());
}

export function isExpired(event: ScheduleItem, now: number) {
  return event.expiresAt != null && !(Date.parse(event.expiresAt) > now);
}

// One clock for the whole catalogue. Wake at an event boundary or IST midnight.
export function useEventClock(events: readonly ScheduleItem[], initialNow: number, alerts = false) {
  const [now, setNow] = useState(initialNow);
  useEffect(() => {
    const elapsed = performance.now();
    for (const event of events) {
      if (!anchors.has(event)) anchors.set(event, event.serverNow - elapsed);
    }
    const instants = events.flatMap(event => [
      event.startDateTime, event.endDateTime, event.registrationOpensAt, event.registrationDeadline, event.expiresAt,
    ]).map(value => Date.parse(value ?? "")).filter(Number.isFinite);
    if (!instants.length) return;
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const current = eventNow(events[0]);
      setNow(current);
      const day = 86_400_000;
      const istOffset = 330 * 60_000;
      let next = current + day - ((current + istOffset) % day);
      if (alerts) {
        for (const event of events) {
          const left = Date.parse(event.registrationDeadline ?? "") - current;
          if (left > day) next = Math.min(next, current + left - day);
          else if (left > 0) next = Math.min(next, current + (left % 60000 || 60000));
        }
      }
      for (const instant of instants) {
        if (instant > current && instant < next) next = instant;
      }
      timer = window.setTimeout(refresh, next - current);
    }
    timer = window.setTimeout(refresh, 0);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, [events, alerts]);
  return Math.max(now, initialNow, events[0]?.serverNow ?? initialNow);
}
