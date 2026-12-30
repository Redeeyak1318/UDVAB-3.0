"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUpRight, Menu, X } from "lucide-react";
import { navigation } from "@/config/navigation";
import { site } from "@/config/site";
import { Container } from "./Container";

export function Navigation() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<string>("home");
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const sections = navigation.map(({ id }) => document.getElementById(id));
    const track = () => {
      const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
      const target = sections.find(section => section?.id === window.location.hash.slice(1));
      const threshold = Math.max(100, window.innerHeight * 0.32);
      const bounds = target?.getBoundingClientRect();
      if (target && bounds && bounds.bottom > 0 &&
          (atEnd || (bounds.top >= 0 && bounds.top <= threshold))) {
        setActive(target.id);
        return;
      }
      const current = sections.filter(section =>
        section && section.getBoundingClientRect().top <= threshold
      ).at(-1);
      setActive(atEnd ? "updates" : current?.id ?? "home");
    };
    track();
    window.addEventListener("scroll", track, { passive: true });
    window.addEventListener("resize", track);
    window.addEventListener("hashchange", track);
    return () => {
      window.removeEventListener("scroll", track);
      window.removeEventListener("resize", track);
      window.removeEventListener("hashchange", track);
    };
  }, []);

  return (
    <header
      className="topbar"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={event => {
        if (event.key === "Escape" && open) {
          setOpen(false);
          toggle.current?.focus();
        }
      }}
    >
      <Container className="mast">
        <a href="#home" aria-label={site.organizer + " — Home"} className="branch" onClick={() => setOpen(false)}>
          <strong>IEEE</strong>
          <span>Dibrugarh University Student Branch</span>
          <b>UDVAB <em>3.0</em></b>
        </a>
        <button
          type="button" className="menu-toggle" ref={toggle}
          aria-expanded={open} aria-controls="main-navigation"
          aria-label={open ? "Close navigation" : "Open navigation"}
          onClick={() => setOpen(!open)}
        >
          {open ? <X aria-hidden /> : <Menu aria-hidden />}
        </button>
        <nav id="main-navigation" aria-label="Main" data-open={open}>
          {navigation.map(({ id, label }) => (
            <a key={id} href={`#${id}`} aria-current={active === id ? "location" : undefined}
              onClick={() => setOpen(false)}>{label}</a>
          ))}
          <a className="register" href="#register" onClick={() => setOpen(false)}>
            Register <ArrowUpRight size={21} aria-hidden />
          </a>
        </nav>
      </Container>
    </header>
  );
}
