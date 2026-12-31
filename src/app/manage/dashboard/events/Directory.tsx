"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useLayoutEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Ellipsis, RefreshCw, Star } from "lucide-react";
import { Select, TextInput } from "@/components/ui";
import { PublicationRefresh } from "@/components/dashboard/PublicationRefresh";
import { PanelState } from "@/components/dashboard/States";
import { displayTime, posterSource, effectivePublications, publicationLabels, root, type ManagedRow } from "@/lib/events/management";
import { registrationLabels } from "@/types/event";
import { changeEvent } from "./actions";
import { Poster } from "./Poster";

const size = 10;
const actionLabels = { duplicate: "Duplicate", archive: "Archive", restore: "Restore as draft", unpublish: "Unpublish" };

function EventActions({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const button = trigger.current;
    const menu = panel.current;
    if (!open || !button || !menu) return;
    const viewport = window.visualViewport;
    const bounds = button.getBoundingClientRect();
    const left = (viewport?.offsetLeft ?? 0) + 12;
    const top = (viewport?.offsetTop ?? 0) + 12;
    const width = Math.min(viewport?.width ?? window.innerWidth, document.documentElement.clientWidth) - 24;
    const height = (viewport?.height ?? document.documentElement.clientHeight) - 24;
    menu.style.maxWidth = width + "px";
    menu.style.maxHeight = "none";
    const size = menu.getBoundingClientRect();
    const below = top + height - bounds.bottom - 8;
    const above = bounds.top - top - 8;
    const up = size.height > below && above > below;
    const available = Math.max(0, Math.min(height, up ? above : below));
    menu.style.maxHeight = available + "px";
    menu.style.left = Math.max(left, Math.min(bounds.right - size.width, left + width - size.width)) + "px";
    menu.style.top = (up ? bounds.top - 8 - Math.min(size.height, available) : bounds.bottom + 8) + "px";
    menu.style.visibility = "visible";
    menu.querySelector("a")?.focus({ preventScroll: true });

    function dismiss(event: Event) {
      if (event.target instanceof Node && menu?.contains(event.target)) return;
      if (menu?.matches(":popover-open")) menu.hidePopover();
    }
    window.addEventListener("scroll", dismiss, true);
    window.addEventListener("resize", dismiss);
    viewport?.addEventListener("resize", dismiss);
    viewport?.addEventListener("scroll", dismiss);
    return () => {
      window.removeEventListener("scroll", dismiss, true);
      window.removeEventListener("resize", dismiss);
      viewport?.removeEventListener("resize", dismiss);
      viewport?.removeEventListener("scroll", dismiss);
      menu.style.visibility = "";
    };
  }, [open]);

  return <div className="ops-actions" onKeyDown={e => {
    if (e.key === "Escape" && panel.current?.matches(":popover-open")) {
      e.preventDefault();
      panel.current.hidePopover();
      trigger.current?.focus({ preventScroll: true });
    }
  }} onBlur={e => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) panel.current?.hidePopover();
  }}>
    <button type="button" ref={trigger} popoverTarget={id} aria-label={"Actions for " + title}>
      <Ellipsis aria-hidden />
    </button>
    <div id={id} ref={panel} popover="auto" role="group" aria-label={"Actions for " + title}
      onToggle={e => setOpen(e.currentTarget.matches(":popover-open"))}
      onClick={e => {
        if (e.target instanceof Element && e.target.closest("a,button")) e.currentTarget.hidePopover();
      }}>
      {children}
    </div>
  </div>;
}

export function Directory({ items, serverNow, next }: {
  items: ManagedRow[]; serverNow: number; next: number | null;
}) {
  const router = useRouter();
  const [filters, setFilters] = useState({ q: "", category: "", publication: "", registration: "", sort: "updated" });
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState("");
  const [busy, start] = useTransition();
  const lock = useRef(false);
  function update(key: keyof typeof filters, value: string) {
    setFilters({ ...filters, [key]: value });
    setPage(1);
  }
  const results = items.filter(e => (!filters.category || filters.category === e.category) &&
    (!filters.publication || filters.publication === e.effective) &&
    (!filters.registration || filters.registration === e.registration) &&
    [e.title,e.category,e.venue].join(" ").toLowerCase().includes(filters.q.trim().toLowerCase()));
  results.sort((a,b) => filters.sort === "title" ? a.title.localeCompare(b.title, "en-IN") :
    filters.sort === "date" ? (a.starts_at ? Date.parse(a.starts_at) : Infinity) -
      (b.starts_at ? Date.parse(b.starts_at) : Infinity) : Date.parse(b.updated_at) - Date.parse(a.updated_at));
  const pages = Math.max(1, Math.ceil(results.length / size));
  const current = Math.min(page, pages);
  function act(item: ManagedRow, action: keyof typeof actionLabels) {
    if (lock.current || busy || !window.confirm(actionLabels[action] + " “" + item.title + "”? " +
      (action === "duplicate" ? "The copy will be an unfeatured draft with registration closed." :
        "This removes publication and expiry times and leaves the event private."))) return;
    lock.current = true;
    setMessage("");
    start(async () => {
      try {
        const result = await changeEvent(item.id, item.updated_at, action);
        if (result.saved && action === "duplicate") router.push(root + "/" + result.saved + "/edit");
        setMessage(result.saved ? "Event updated." : result.message);
      } catch { setMessage("Change not confirmed. Refresh before retrying."); }
      finally { lock.current = false; }
    });
  }
  return <>
    <PublicationRefresh at={next} serverNow={serverNow} />
    <section className="desk-panel" aria-label="Event directory" aria-busy={busy}>
      <div className="ops-filters">
        <TextInput type="search" label="Search events" placeholder="Title, category or venue" value={filters.q} onChange={e => update("q", e.target.value)} />
        <Select label="Category" value={filters.category} onChange={e => update("category", e.target.value)}>
          <option value="">All categories</option>
          {[...new Set(items.map(item => item.category))].sort().map(c => <option key={c}>{c}</option>)}
        </Select>
        <Select label="Publication" value={filters.publication} onChange={e => update("publication", e.target.value)}>
          <option value="">All states</option>
          {effectivePublications.map(key => <option key={key} value={key}>{publicationLabels[key]}</option>)}
        </Select>
        <Select label="Registration" value={filters.registration} onChange={e => update("registration", e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(registrationLabels).map(([key,label]) => <option key={key} value={key}>{label}</option>)}
        </Select>
        <Select label="Sort by" value={filters.sort} onChange={e => update("sort", e.target.value)}>
          <option value="updated">Last updated</option><option value="date">Event date</option><option value="title">Title</option>
        </Select>
      </div>
      <div className="ops-bar">
        <span className="technical" role="status">{results.length} results</span>
        {(filters.q || filters.category || filters.publication || filters.registration || filters.sort !== "updated") && <button onClick={() => {
          setFilters({ q: "", category: "", registration: "", publication: "", sort: "updated" }); setPage(1);
        }}>Reset</button>}
        <button disabled={busy} onClick={() => start(() => router.refresh())}><RefreshCw size={16} aria-hidden />{busy ? "Working…" : "Refresh"}</button>
      </div>
      {message && <p className="ops-note" role="status">{message}</p>}
      {!results.length && <PanelState>{items.length ? "No matching events. Try different filters." : "No events yet. Create an event to start a private draft."}</PanelState>}
      {results.slice((current - 1) * size, current * size).map(item => {
        const path = root + "/" + item.id;
        const secondary = item.effective === "archived" ? "restore" : "archive";
        return <article className="ops-row" key={item.id}>
          <Poster src={posterSource(item)} alt={item.poster_alt ?? ""} />
          <div>
            <p className="technical">{item.category} {item.is_featured && <span><Star size={14} aria-hidden /> Featured</span>}</p>
            <h2><Link href={path + "/preview"} prefetch={false}>{item.title}</Link></h2>
            <small>Updated {displayTime(item.updated_at)}</small>
          </div>
          <div><strong>{displayTime(item.starts_at)}</strong><p>{item.venue || "Venue TBA"}</p>
            {item.schedule_override && <span className="technical">{item.schedule_override}</span>}</div>
          <div><span className="desk-tag technical">{publicationLabels[item.effective]}</span>
            <p>{item.visibility} · {registrationLabels[item.registration]}</p></div>
          <EventActions title={item.title}>
              <Link href={path + "/edit"} prefetch={false}>Edit</Link><Link href={path + "/preview"} prefetch={false}>Preview</Link>
              <button disabled={busy} onClick={() => act(item, "duplicate")}>Duplicate</button>
              {["published","scheduled","expired","private"].includes(item.effective) &&
                <button disabled={busy} onClick={() => act(item, "unpublish")}>Unpublish</button>}
              <button disabled={busy} onClick={() => act(item, secondary)}>{actionLabels[secondary]}</button>
          </EventActions>
        </article>;
      })}
      {pages > 1 && <nav className="ops-bar" aria-label="Events pagination">
        <button disabled={current <= 1} onClick={() => setPage(current - 1)}>Previous</button>
        <span>Page {current} of {pages}</span>
        <button disabled={current >= pages} onClick={() => setPage(current + 1)}>Next</button>
      </nav>}
    </section>
  </>;
}
