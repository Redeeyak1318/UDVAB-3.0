"use client";

import { useMemo, useSyncExternalStore } from "react";

const savedKey = "udvab:saved-events:v1";
const viewKey = "udvab:event-view:v1";
const changed = "udvab:preferences";
const memory = new Map<string, string>();

function read(key: string) {
  if (memory.has(key)) return memory.get(key) ?? "";
  try { return window.localStorage.getItem(key) ?? ""; }
  catch { return ""; }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
    memory.delete(key);
  } catch {
    memory.set(key, value);
  }
  window.dispatchEvent(new Event(changed));
}

function subscribe(notify: () => void) {
  function sync(event: StorageEvent) {
    if (event.key === null) memory.clear();
    else memory.delete(event.key);
    notify();
  }
  window.addEventListener("storage", sync);
  window.addEventListener(changed, notify);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener(changed, notify);
  };
}

function parseIds(raw: string): Set<string> {
  try {
    const data: unknown = JSON.parse(raw || "[]");
    if (Array.isArray(data)) return new Set(data.filter(id => typeof id === "string"));
  } catch { /* Ignore corrupted browser preferences. */ }
  return new Set();
}

const serverSnapshot = () => "";
const savedSnapshot = () => read(savedKey);
const viewSnapshot = () => read(viewKey);

export function useSavedEvents() {
  const raw = useSyncExternalStore(subscribe, savedSnapshot, serverSnapshot);
  const saved = useMemo(() => parseIds(raw), [raw]);
  function toggle(id: string) {
    const next = parseIds(savedSnapshot());
    if (next.has(id)) next.delete(id);
    else next.add(id);
    write(savedKey, JSON.stringify([...next]));
  }
  return { saved, toggle };
}

export type EventView = "grid" | "list";

export function useEventView() {
  const raw = useSyncExternalStore(subscribe, viewSnapshot, serverSnapshot);
  const view: EventView = raw === "list" ? "list" : "grid";
  return { view, setView: (value: EventView) => write(viewKey, value) };
}
