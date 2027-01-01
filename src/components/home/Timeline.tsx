"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Select } from "@/components/ui";
import type { PublicEvent } from "@/types/event";

export function Timeline({ events }: { events: readonly PublicEvent[] }) {
  const [day, setDay] = useState("");
  const days = [...new Set(events.flatMap(event => event.date ? [event.date] : []))];
  const activeDay = days.includes(day) ? day : "";
  const visible = activeDay ? events.filter(event => event.date === activeDay) : events;

  return (
    <>
      {days.length > 1 && (
        <Select label="Filter by day" value={activeDay} onChange={event => setDay(event.target.value)}>
          <option value="">All days</option>
          {days.map(date => <option key={date}>{date}</option>)}
        </Select>
      )}
      <ol className="timeline">
        {visible.map(event => (
          <li key={event.id}>
            <a href={"#" + event.id}>
              <span className="technical">{event.category}</span>
              <h3>{event.title} <ArrowUpRight aria-hidden /></h3>
              <span className="technical">
                {event.scheduleOverride || [event.date, event.time && event.time + " IST"].filter(Boolean).join(" / ") || "Time pending"}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </>
  );
}
