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
import { useEventClock } from "./useEventClock";

type Props = { items: readonly PublicEvent[]; initialNow: number; initialSearch: string };

export function EventCatalogue({ items, initialNow, initialSearch }: Props) {
  const now = useEventClock(items, initialNow);
  const { saved, toggle } = useSavedEvents();
  const { view, setView } = useEventView();
  const filters = useCatalogueFilters(initialSearch);
  const { query, registration, savedOnly, category, change } = filters;
  const savedCount = items.filter(item => saved.has(item.id)).length;
  const results = discover(items, now, { ...filters, saved });

  function clear() {
    change("clear");
    document.getElementById("event-search")?.focus({ preventScroll: true });
  }

  const [Icon, title, description]: [typeof Bookmark, string, string] = !items.length
    ? [CalendarDays, "Events are coming soon.", "Stay tuned for the official lineup."]
    : savedOnly && !savedCount
      ? [Bookmark, "No saved events yet.", "Bookmark events to find them here."]
      : savedOnly
        ? [Bookmark, "No saved events match.", "Adjust the filters or browse all events."]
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
        view={view} setView={setView} clear={clear} />
      <Divider />
      <EventDetailsProvider>
        <EventResults view={view} order={JSON.stringify(results.map(item => item.event.id))}>
          {results.length ? results.map(({ event, status }) => (
            <EventCard key={event.id} event={event}
              discovery={{ status, saved: saved.has(event.id), toggle, list: view === "list" }} />
          )) : (
            <section className="catalogue-empty">
              <Icon size={30} aria-hidden />
              <h2>{title}</h2>
              <p>{description}</p>
              {items.length > 0 && <Button onClick={clear}>{savedOnly ? "Browse Events" : "Clear Filters"}</Button>}
            </section>
          )}
        </EventResults>
      </EventDetailsProvider>
    </>
  );
}
