"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Select } from "@/components/ui";
import type { FestivalEvent } from "@/mocks/home";

export function Timeline({ events }: { events: readonly FestivalEvent[] }) {
  const [day, setDay] = useState("");
  const days = [...new Set(events.flatMap(event => event.date ? [event.date] : []))];
  const visible = day ? events.filter(event => event.date === day) : events;

  return (
    <>
      {days.length > 1 && (
        <Select label="Filter by day" value={day} onChange={event => setDay(event.target.value)}>
          <option value="">All days</option>
          {days.map(date => <option key={date}>{date}</option>)}
        </Select>
      )}
      <ol className="timeline">
        {visible.map(event => (
          <li key={event.id}>
            <a href={`#${event.id}`}>
              <span className="technical">{event.category}</span>
              <h3>{event.title} <ArrowUpRight aria-hidden /></h3>
              <span className="technical">
                {event.date ?? "Date pending"} / {event.time ? `${event.time} IST` : "Time pending"}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </>
  );
}
