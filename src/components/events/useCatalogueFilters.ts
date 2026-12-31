import { useEffect, useRef, useState } from "react";
import { normalize, sortOptions } from "@/lib/events/discovery";
import type { FilterKey } from "./EventToolbar";

const keys = ["q", "category", "registration", "sort", "saved", "day", "venue"];

function canonicalSearch(search: string) {
  const params = new URLSearchParams(search);
  if (!params.has("category") || !params.getAll("saved").includes("1")) return search;
  params.delete("category");
  params.set("saved", "1");
  return params.toString();
}

export function useCatalogueFilters(initial: string) {
  const [snapshot, setSnapshot] = useState(() => canonicalSearch(initial));
  const current = useRef(snapshot);
  const editing = useRef(false);
  const timer = useRef<number | null>(null);

  useEffect(() => {
    function readLocation() {
      const url = new URL(window.location.href);
      const raw = url.search.slice(1);
      const search = canonicalSearch(raw);
      if (search !== raw) {
        url.search = search;
        window.history.replaceState(null, "", url);
      }
      return search;
    }
    readLocation();
    function restore() {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = null;
      editing.current = false;
      current.current = readLocation();
      setSnapshot(current.current);
    }
    window.addEventListener("popstate", restore);
    return () => {
      window.removeEventListener("popstate", restore);
      if (timer.current !== null) window.clearTimeout(timer.current);
    };
  }, []);

  function commit(search: boolean) {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    const url = new URL(window.location.href);
    url.search = current.current;
    if (url.href === window.location.href) return;
    if (search && editing.current) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
    editing.current = search;
  }

  function change(key: FilterKey | "day" | "venue", value = "") {
    const next = new URLSearchParams(current.current);
    if (key === "category") next.delete("saved");
    if (key === "saved") next.delete("category");
    if (key === "clear") keys.forEach(name => next.delete(name));
    else if (value) next.set(key, value);
    else next.delete(key);
    current.current = next.toString();
    setSnapshot(current.current);
    if (timer.current !== null) window.clearTimeout(timer.current);
    if (key === "q" && value) timer.current = window.setTimeout(() => commit(true), 180);
    else commit(key === "q");
  }

  function finishSearch() {
    if (timer.current !== null) commit(true);
    editing.current = false;
  }

  const params = new URLSearchParams(snapshot);
  const requested = normalize(params.get("sort") ?? "");
  return {
    query: params.get("q") ?? "",
    day: params.get("day") ?? "",
    venue: params.get("venue") ?? "",
    category: normalize(params.get("category") ?? ""),
    registration: normalize(params.get("registration") ?? ""),
    sort: Object.hasOwn(sortOptions, requested) ? requested : "default",
    savedOnly: params.get("saved") === "1",
    change, finishSearch,
  };
}
