"use client";

import { Bookmark, CalendarDays, ListFilter, SearchX } from "lucide-react";
import { Button, Divider, IndustrialStripes } from "@/components/ui";
import { discover } from "@/lib/events/discovery";
import type { PublicEvent } from "@/types/event";
import { EventCard } from "./EventCard";
import { EventDetailsProvider } from "./EventDetails";
import { EventResults } from "./EventResults";
import { EventToolbar } from "./EventToolbar";
import { useCatalogueFilters } from "./useCatalogueFilters";
import { useSavedEvents, useEventView } from "./useSavedEvents";
import { isExpired, useEventClock } from "./useEventClock";

type Props = { items: readonly PublicEvent[]; initialNow: number; initialSearch: string };

export function EventCatalogue({ items: snapshot, initialNow, initialSearch }: Props) {
  const now = useEventClock(snapshot, initialNow);
  const items = snapshot.filter(event => !isExpired(event, now));
  const { saved, toggle } = useSavedEvents();
  const { view, setView } = useEventView();
  const filters = useCatalogueFilters(initialSearch);
  const { query, registration, savedOnly, category, change } = filters;
  const savedCount = items.filter(item => saved.has(item.id)).length;
  const results = discover(items, now, { ...filters, saved });

  // Bookmarks are IDs only. Both views must originate from the current public snapshot.
  const fallback = savedOnly && savedCount > 0 && results.length === 0;
  const cards = fallback
    ? discover(items, now, { ...filters, saved, query: "", registration: "", category: "" })
    : results;

  function clear(savedSearch = false) {
    if (savedSearch) {
      change(query ? "q" : "registration", "");
      filters.finishSearch();
    } else change("clear");
    document.getElementById("event-search")?.focus({ preventScroll: true });
  }

  const [Icon, title, description]: [typeof Bookmark, string, string] = !items.length
    ? [CalendarDays, "Events coming soon", "The next lineup of UDVAB 3.0 events will be announced here. Stay tuned."]
    : savedOnly && !savedCount
      ? [Bookmark, "No saved events yet.", "Bookmark events to find them here."]
      : savedOnly
        ? [SearchX, "NO SAVED EVENTS MATCH YOUR SEARCH.", "Try another search or clear your filters."]
        : category && !query.trim() && !registration
          ? [SearchX, "No events in this category.", "Browse all events or choose a different category."]
        : registration && !query.trim() && !category
          ? [ListFilter, "No events with this registration status.", "Choose another status to see more events."]
          : [SearchX, "No events found.", "Try another keyword or adjust your filters."];

  return (
    <>
      <header className="catalogue-header">
        <h1>All Events <IndustrialStripes /></h1>
        <p>Discover competitions, workshops and experiences at UDVAB 3.0.</p>
      </header>
      <Divider />
      <EventToolbar {...filters} items={items}
        savedCount={savedCount} resultCount={results.length}
        view={view} setView={setView} clear={() => clear()} />
      <Divider />
      <EventDetailsProvider items={items}>
        {fallback && <>
          <section className="catalogue-empty" aria-labelledby="saved-no-match">
            <Icon size={30} aria-hidden />
            <h2 id="saved-no-match">{title}</h2>
            <p>{description}</p>
            <Button onClick={() => clear(true)}>Clear Search</Button>
          </section>
          <Divider />
          <h2 className="saved-heading" id="saved-heading">YOUR SAVED EVENTS <IndustrialStripes /></h2>
        </>}
        <EventResults view={view} fallback={fallback} publicIds={new Set(items.map(item => item.id))}
          order={JSON.stringify(cards.map(item => item.event.id))}>
          {cards.length ? cards.map(({ event, status }) => (
            <EventCard key={event.id} event={event}
              discovery={{ status, saved: saved.has(event.id), toggle, list: view === "list" }} />
          )) : (
            <section className="catalogue-empty">
              <Icon size={30} aria-hidden />
              <h2>{title}</h2>
              <p>{description}</p>
              {items.length > 0 && <Button onClick={() => clear()}>{savedOnly ? "Browse Events" : "Clear Filters"}</Button>}
            </section>
          )}
        </EventResults>
      </EventDetailsProvider>
    </>
  );
}
