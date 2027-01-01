"use client";

import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { Select } from "@/components/ui";
import { dateLabel, linkedEvent, type ScheduleRow } from "@/lib/events/schedule";

export function Timeline({ rows }: { rows: readonly ScheduleRow[] }) {
  const [day, setDay] = useState("");
  const days = [...new Set(rows.map(row => row.key).filter(Boolean))];
  const activeDay = days.includes(day) ? day : "";
  const visible = activeDay ? rows.filter(row => row.key === activeDay) : rows;

  return (
    <>
      {days.length > 1 && (
        <Select label="Filter by day" value={activeDay} onChange={event => setDay(event.target.value)}>
          <option value="">All days</option>
          {days.map(date => <option value={date} key={date}>{dateLabel(date)}</option>)}
        </Select>
      )}
      <ol className="timeline">
        {visible.map(({ event, key, clock }) => (
          <li key={event.id}>
            <a href={linkedEvent(event) ? (event.isFeatured ? "#" + event.id : "/events/" + event.slug) : "/schedule#slot-" + event.id}>
              <span className="technical">{event.category}</span>
              <h3>{event.title} <ArrowUpRight aria-hidden /></h3>
              <span className="technical">
                {event.scheduleOverride && event.scheduleOverride + " / "}{key ? dateLabel(key) + " / " + clock : "Time pending"}{event.scheduleChanged && " · Changed"}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </>
  );
}
