"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CalendarPlus, RefreshCw } from "lucide-react";
import { IndustrialStripes, Select, TextInput } from "@/components/ui";
import { PublicationRefresh } from "@/components/dashboard/PublicationRefresh";
import { dateLabel } from "@/lib/events/schedule";
import { publicationLabels, root } from "@/lib/events/management";
import { describe, venueKey, type Entry } from "@/lib/events/programme";
import { Editor } from "./Editor";

const blank = { query: "", day: "", venue: "", type: "", source: "", status: "", publication: "" };
const distinct = (values: string[]) => [...new Set(values.filter(Boolean))].sort();
type Row = ReturnType<typeof describe>;

export function Board({ items, now }: { items: Entry[]; now: number }) {
  const [filters, set] = useState(blank);
  const [compact, setCompact] = useState(false);
  const [editing, edit] = useState<{ item: Entry | null; preview: boolean } | null>(null);
  const [review,setReview]=useState<string>();
  const [message, report] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const rows = items.map(item => describe(item, now)).sort((a,b) =>
    (a.key ? a.start : Infinity) - (b.key ? b.start : Infinity));
  const next = rows.reduce<number | null>((at, row) =>
    row.next !== null && (at === null || row.next < at) ? row.next : at, null);
  const scheduled = rows.filter(row => !row.incomplete);
  const metrics = ["Total scheduled","Upcoming","Happening now","Completed","Postponed","Cancelled"];
  const days = distinct([...rows.map(row => row.key), filters.day]);
  const venues = new Map<string,string>();
  for (const { item } of rows) if (item.venue) venues.set(venueKey(item.venue),item.venue);
  const visible = rows.filter(({ item, state, effective, key }) =>
    (!filters.day || filters.day === key) &&
    (!filters.venue || filters.venue === venueKey(item.venue ?? "")) &&
    (!filters.type || filters.type === item.activity_type) &&
    (!filters.source || filters.source === item.source) &&
    (!filters.status || filters.status === state) &&
    (!filters.publication || filters.publication === publicationLabels[effective]) &&
    venueKey(item.title + " " + (item.venue ?? "")).includes(venueKey(filters.query)));
  function filter(key: keyof typeof blank, label: string, options: string[]) {
    return <Select label={label} value={filters[key]} onChange={e => set({ ...filters, [key]: e.target.value })}>
      <option value="">All</option>
      {options.map(value => <option key={value} value={value}>{key === "venue" ? venues.get(value) : key === "source" ? (value === "event" ? "Linked events" : "Standalone activities") : value}</option>)}
      {filters[key] && !options.includes(filters[key]) && <option value={filters[key]}>{filters[key]}</option>}
    </Select>;
  }
  function section(title: string, group: Row[]) {
    if (!group.length) return null;
    return <section className="desk-panel plan-group" key={title}>
      <h2>{title}</h2>
      <ol>{group.map(({ item, state, clock, effective, key }) => {
        const path = root + "/" + item.id;
        return <li key={item.source + item.id}>
          <div className="technical">{key && dateLabel(key)}<br />{clock}</div>
          <div><p className="technical">{item.source} / {item.activity_type}</p>
            <h3>{item.title}</h3><p>{item.venue || "Venue pending"}{item.schedule_changed && " · Schedule changed"}</p>
          </div>
          <div><span className="desk-tag technical">{publicationLabels[effective]}</span>
            <p data-live={state === "Happening now"}>{state}</p></div>
          <div className="plan-actions">
            {item.source === "event" ? <>
              <Link prefetch={false} href={path + "/preview"}>View event</Link>
              <Link prefetch={false} href={path + "/edit"}>Full editor</Link>
            </> : <button onClick={() => edit({ item, preview: true })}>Preview</button>}
            <button onClick={() => edit({ item, preview: false })}>Edit schedule</button>
          </div>
        </li>;
      })}</ol>
    </section>;
  }
  return <div className="plan">
    <PublicationRefresh at={next} serverNow={now} />
    <div className="desk-heading">
      <div><p className="technical">Festival programme / IST</p><h1>Schedule Management <IndustrialStripes /></h1></div>
      <button className="button" onClick={() => edit({ item: null, preview: false })}><CalendarPlus size={18} />Create activity</button>
    </div>
    <dl className="desk-metrics">{metrics.map((name,i) => <div key={name}><dt>{name}</dt>
      <dd>{i === 0 ? scheduled.length : scheduled.filter(row => row.state === name).length}</dd></div>)}</dl>
    <p className="plan-note">Totals include all complete schedules. Happening now counts currently published items only.</p>
    <section className="desk-panel">
      <div className="plan-tools">
        {["",...days].map(key => <button key={key} aria-pressed={filters.day === key}
          onClick={() => set({ ...filters, day: key })}>{key ? dateLabel(key) : "All days"}</button>)}
      </div>
      <div className="plan-fields">
        <TextInput type="search" label="Title or venue" value={filters.query} onChange={e => set({ ...filters, query: e.target.value })} />
        {filter("venue","Venue",[...venues.keys()].sort())}
        {filter("type","Activity type",distinct(items.map(item => item.activity_type)))}
        {filter("source","Source",["event","activity"])}
        {filter("status","Schedule status",distinct(rows.map(row => row.state)))}
        {filter("publication","Publication",Object.values(publicationLabels))}
      </div>
      <div className="plan-tools">
        <button aria-pressed={!compact} onClick={() => setCompact(false)}>Timeline</button>
        <button aria-pressed={compact} onClick={() => setCompact(true)}>Compact list</button>
        <button disabled={pending} onClick={() => start(() => router.refresh())}><RefreshCw size={16} />{pending ? "Refreshing…" : "Refresh"}</button>
        {Object.values(filters).some(Boolean) && <button onClick={() => set(blank)}>Clear filters</button>}
      </div>
    </section>
    <p role="status">{message} {review && <Link href={"/manage/dashboard/updates/"+review+"/edit"}>Review Draft →</Link>}</p>
    <div data-compact={compact}>
      {!visible.length && <p className="desk-panel">{rows.length ? "No matching schedule items." : "Create an activity or add an event to start the schedule."}</p>}
      {compact ? section("Scheduled items",visible.filter(row => !row.incomplete)) :
        days.map(day => section(dateLabel(day),visible.filter(row => row.key === day && !row.incomplete)))}
      {section("Unscheduled",visible.filter(row => row.incomplete))}
    </div>
    {editing && <Editor item={editing.item} preview={editing.preview} now={now}
      close={(result,draft) => { edit(null); if (result) {report(result);setReview(draft);} }} />}
  </div>;
}
