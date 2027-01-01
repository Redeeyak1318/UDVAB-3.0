"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, ExternalLink, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import { AccountAction } from "@/app/manage/Controls";
import { IndustrialStripes } from "@/components/ui";
import { Avatar } from "./Avatar";
import { navigation, overview, profile, team, events, schedule, updates, registrations } from "./navigation";

type Identity = { name: string; picture: string | null; role: string; owner: boolean };

function IdentityLabel({ person }: { person: Identity }) {
  return <><Avatar {...person} /><span className="desk-identity">{person.name}<small className="technical">{person.role}</small></span></>;
}

function Sidebar({ person, close }: { person: Identity; close?: () => void }) {
  const path = usePathname();
  return <>
    <div className="desk-brand">
      <Link href={overview} onClick={close} aria-label="UDVAB 3.0 overview">
        <IndustrialStripes /><span>UDVAB <b>3.0</b></span>
      </Link>
      {close && <button onClick={close} aria-label="Close navigation"><X aria-hidden /></button>}
    </div>
    <nav aria-label="Organizer navigation">
      {navigation.filter(group => !group.ownerOnly || person.owner).map(group => (
        <div className="desk-group" key={group.title}>
          <p className="technical">{group.title}</p>
          {group.items.map(({ label, icon: Icon, href }) => {
            const body = <><Icon size={18} aria-hidden /><span>{label}</span></>;
            return href ? <Link key={label} href={href} title={label} aria-label={label} prefetch={false}
              aria-current={path === href || ((href === team || href === events || href === updates || href === registrations) && path.startsWith(href + "/")) ? "page" : undefined} onClick={close}>{body}</Link>
              : <button key={label} type="button" aria-disabled="true" aria-label={label + ", coming soon"}
                title={label + " · Coming soon"}>{body}<small>Soon</small></button>;
          })}
          {group.title === "Account" && <div className="desk-logout" title="Sign out"><AccountAction mode="logout" /></div>}
        </div>
      ))}
    </nav>
    <Link className="desk-user" href={profile} onClick={close} title={person.name + " · " + person.role}
      aria-label={"My Profile, " + person.name + ", " + person.role}><IdentityLabel person={person} /></Link>
  </>;
}

function ProfileMenu({ person }: { person: Identity }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (menu.current && event.target instanceof Node && !menu.current.contains(event.target)) menu.current.open = false;
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape" && menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  return <details ref={menu} className="desk-menu" onBlur={e => {
    if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false;
  }}>
    <summary aria-label={"Account menu, " + person.name + ", " + person.role}>
      <IdentityLabel person={person} /><ChevronDown size={17} aria-hidden />
    </summary>
    <div>
      <Link href={profile} onClick={() => { if (menu.current) menu.current.open = false; }}>My Profile</Link>
      <AccountAction mode="logout" />
    </div>
  </details>;
}

export function Workspace({ person, compact, children }: {
  person: Identity; compact: boolean; children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(compact);
  const drawer = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 60rem)");
    function resize() { if (desktop.matches) drawer.current?.close(); }
    desktop.addEventListener("change", resize);
    return () => desktop.removeEventListener("change", resize);
  }, []);
  function toggle() {
    setCollapsed(!collapsed);
    document.cookie = "udvab-sidebar=" + (collapsed ? "full" : "compact") + "; Path=/manage; Max-Age=31536000; SameSite=Lax";
  }
  const Toggle = collapsed ? PanelLeftOpen : PanelLeftClose;
  return <div className="desk" data-compact={collapsed}>
    <a className="desk-skip" href="#workspace">Skip to workspace</a>
    <aside id="desktop-navigation" className="desk-rail"><Sidebar person={person} /></aside>
    <dialog ref={drawer} className="desk-drawer" aria-label="Organizer navigation"
      onClick={e => { if (e.target === e.currentTarget) drawer.current?.close(); }}>
      <div className="desk-rail"><Sidebar person={person} close={() => drawer.current?.close()} /></div>
    </dialog>
    <div className="desk-body">
      <header className="desk-top">
      <button className="desk-toggle" onClick={toggle} aria-controls="desktop-navigation"
          aria-expanded={!collapsed} aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}><Toggle aria-hidden /></button>
        <button className="desk-open" aria-label="Open navigation" aria-haspopup="dialog"
          onClick={() => drawer.current?.showModal()}><Menu aria-hidden /></button>
        <nav aria-label="Breadcrumb"><Link href={overview}>Management</Link>
          <span aria-current="page">{path === profile ? "My Profile" : path === schedule ? "Schedule" : path.startsWith(team) ? "Team Management" : path.startsWith(registrations) ? "Registrations" : path.startsWith(updates) ? "Updates" : path.startsWith(events) ? "Events" : "Overview"}</span>
        </nav>
        <Link className="desk-visit" href="/" aria-label="View Website"><span>View Website</span><ExternalLink size={16} aria-hidden /></Link>
        <ProfileMenu person={person} />
      </header>
      <main id="workspace" tabIndex={-1}>{children}</main>
    </div>
  </div>;
}
