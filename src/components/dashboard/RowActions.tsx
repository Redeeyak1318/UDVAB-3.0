"use client";

import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Ellipsis } from "lucide-react";

export function RowActions({ title, children }: { title: string; children: ReactNode }) {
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

