import {
  Bookmark, Bot, CodeXml, Cpu, Layers, LayoutGrid, List, RotateCcw,
  Search, Wrench, X, type LucideIcon,
} from "lucide-react";
import { Divider, Select, TextInput } from "@/components/ui";
import { normalize, sortOptions } from "@/lib/events/discovery";
import { registrationLabels, type PublicEvent } from "@/types/event";
import type { EventView } from "./useSavedEvents";

const icons = new Map<string, LucideIcon>([
  ["robotics", Bot], ["programming", CodeXml], ["electronics", Cpu],
  ["workshop", Wrench], ["workshops", Wrench],
]);

export type FilterKey = "q" | "category" | "registration" | "sort" | "saved" | "clear";

type ToolbarProps = {
  items: readonly PublicEvent[];
  query: string;
  category: string;
  registration: string;
  sort: string;
  savedOnly: boolean;
  savedCount: number;
  resultCount: number;
  view: EventView;
  setView: (view: EventView) => void;
  change: (key: FilterKey, value?: string) => void;
  finishSearch: () => void;
  clear: () => void;
};

// Only correct a covered focus target or a partially obscured field after an interaction.
function revealCatalogueField(control: HTMLElement, checkLabels = false) {
  const header = control.closest("#catalogue")?.querySelector(".topbar");
  if (!header) return;
  const edge = header.getBoundingClientRect().bottom;
  const fields = checkLabels
    ? control.querySelectorAll(".field")
    : [control.closest(".field") ?? control];
  for (const field of fields) {
    const { top, bottom } = field.getBoundingClientRect();
    if (top >= edge || (checkLabels && bottom <= edge)) continue;
    window.scrollBy({ top: top - edge - 12, behavior: "instant" });
    break;
  }
}

export function EventToolbar({
  items, query, category, registration, sort, savedOnly, savedCount, resultCount,
  view, setView, change, finishSearch, clear,
}: ToolbarProps) {
  const categories = new Map<string, { label: string; count: number }>();
  for (const item of items) {
    const key = normalize(item.category);
    const current = categories.get(key);
    if (current) current.count++;
    else categories.set(key, { label: item.category, count: 1 });
  }
  categories.delete("");
  const total = savedOnly ? savedCount : items.length;
  const filtered = !!(query || category || registration || savedOnly || sort !== "default");

  return (
    <div className="catalogue-toolbar" onFocusCapture={e => revealCatalogueField(e.target)}
      onChangeCapture={e => revealCatalogueField(e.currentTarget, true)}
      onClick={e => {
        if (e.target instanceof Element && e.target.closest("button")) revealCatalogueField(e.currentTarget, true);
      }}>
      <div className="discovery-controls">
        <div className="catalogue-search" role="search">
          <Search size={20} aria-hidden />
          <TextInput id="event-search" label="Search events" type="search" autoComplete="off"
            placeholder="Name, category or keyword" value={query}
            onChange={event => change("q", event.target.value)}
            onKeyDown={event => { if (event.key === "Enter") finishSearch(); }}
            onBlur={finishSearch} />
          {query && <button type="button" aria-label="Clear search" onMouseDown={e => e.preventDefault()} onClick={() => {
            change("q", "");
            finishSearch();
            document.getElementById("event-search")?.focus({ preventScroll: true });
          }}><X size={18} aria-hidden /></button>}
        </div>
        <Select label="Registration" value={registration}
          onChange={event => change("registration", event.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(registrationLabels).map(([value, label]) =>
            <option key={value} value={value}>{value === "not-required" ? "Registration not required" : label}</option>
          )}
          {registration && !Object.hasOwn(registrationLabels, registration) &&
            <option value={registration}>Unknown status</option>}
        </Select>
        <Select label="Sort by" value={sort}
          onChange={event => change("sort", event.target.value === "default" ? "" : event.target.value)}>
          {Object.entries(sortOptions).map(([value, label]) =>
            <option key={value} value={value}>{label}</option>
          )}
        </Select>
        <div role="group" aria-label="Event layout" className="view-switch">
          {(["grid", "list"] as const).map(mode => {
            const Icon = mode === "grid" ? LayoutGrid : List;
            return <button type="button" key={mode} aria-label={mode === "grid" ? "Grid view" : "List view"}
              aria-pressed={view === mode} onClick={() => setView(mode)}><Icon size={19} aria-hidden /></button>;
          })}
        </div>
      </div>
      <Divider />
      <div className="discovery-filters" role="group" aria-label="Event categories and saved events">
        <div className="category-options">
          <button type="button" aria-pressed={!savedOnly && !category} onClick={() => change("category")}>
            <LayoutGrid size={17} aria-hidden />All Events ({items.length})
          </button>
          {Array.from(categories, ([value, { label, count }]) => {
            const Icon = icons.get(value) ?? Layers;
            return <button type="button" key={value} aria-pressed={category === value}
              onClick={() => change("category", value)}>
              <Icon size={17} aria-hidden />{label} ({count})
            </button>;
          })}
        </div>
        <button type="button" aria-pressed={savedOnly} onClick={() => change("saved", "1")}>
          <Bookmark size={17} aria-hidden />Saved ({savedCount})
        </button>
        <div className="catalogue-count">
          <p role="status" aria-atomic="true" className="technical">
            {resultCount} of {total} {savedOnly ? "saved " : ""}{total === 1 ? "event" : "events"}
          </p>
          {filtered && <button type="button" onClick={clear}>
            <RotateCcw size={15} aria-hidden />Clear filters
          </button>}
        </div>
      </div>
    </div>
  );
}
