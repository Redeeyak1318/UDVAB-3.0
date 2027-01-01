"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Copy, Crown, Mail, MailPlus, RefreshCw, ShieldCheck, UserMinus, Users, X } from "lucide-react";
import { Avatar } from "@/components/dashboard/Avatar";
import { PanelState } from "@/components/dashboard/States";
import { IndustrialStripes, TextInput } from "@/components/ui";
import type { TeamData } from "@/services/team";
import { manageTeam } from "./actions";

type Tab = "all" | "active" | "pending" | "revoked";
type DialogState = { action: "invite" } | { action: "cancel" | "reinvite" | "revoke"; id: string; label: string };
type Notice = Awaited<ReturnType<typeof manageTeam>>;
const labels = { invite: "Invite Admin", revoke: "Revoke access", reinvite: "Reinvite administrator", cancel: "Cancel invitation" };
const details = {
  invite: "Administrators can manage festival events, announcements and content uploads. Only the Owner controls team access and website settings.",
  revoke: "This administrator will lose access on their next protected request. Membership and audit history will be retained.",
  reinvite: "A new 48-hour invitation will be sent. Access stays revoked until the same verified Google account explicitly accepts.",
  cancel: "This invitation will no longer be valid. The recipient cannot use it to join the team.",
};

function Confirm({ state, pending, error, close, submit }: {
  state: DialogState; pending: boolean; error: string; close: () => void;
  submit: (action: DialogState["action"], value: string) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector("input")?.focus();
    return () => dialog?.close();
  }, []);
  const invite = state.action === "invite";
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    submit(state.action, state.action === "invite" ? String(new FormData(e.currentTarget).get("email") ?? "") : state.id);
  }
  return <dialog ref={ref} className="team-dialog" aria-labelledby="team-title" aria-describedby="team-description"
    onCancel={e => { e.preventDefault(); if (!pending) close(); }}>
    <form onSubmit={onSubmit} aria-busy={pending}>
      <header><h2 id="team-title">{labels[state.action]}</h2>
        <button type="button" aria-label="Close dialog" onClick={close} disabled={pending}><X aria-hidden /></button>
      </header>
      {state.action === "invite" ? <>
        <TextInput name="email" type="email" required maxLength={254} label="Google email address" autoComplete="off"
          placeholder="Google account email" readOnly={pending} />
        <div className="team-role technical"><ShieldCheck size={18} aria-hidden /> Administrator · Expires in 48 hours</div>
      </> : <strong>{state.label}</strong>}
      <p id="team-description">{details[state.action]}</p>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button type="button" disabled={pending} onClick={close}>{state.action === "cancel" ? "Keep invitation" : "Cancel"}</button>
        <button type="submit" className="team-primary" disabled={pending}>
          {pending ? "Processing…" : invite ? "Send Invitation" : labels[state.action]}
        </button>
      </footer>
    </form>
  </dialog>;
}

export function Team({ data, invite }: { data: TeamData; invite: boolean }) {
  const { members, pending: offers, location } = data;
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("all");
  const [query, setQuery] = useState("");
  const [dialog, setDialog] = useState<DialogState | null>(invite ? { action: "invite" } : null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [formError, setFormError] = useState("");
  const [manual, setManual] = useState(false);
  const [busy, start] = useTransition();
  const locked = useRef(false);
  const inviteButton = useRef<HTMLButtonElement>(null);
  const origin = useRef<HTMLElement | null>(null);
  const active = members.filter(m => !m.owner && m.active);
  const revoked = members.filter(m => !m.owner && !m.active);
  const tabs: [Tab, string, number][] = [
    ["all", "All Members", members.length], ["active", "Active Admins", active.length],
    ["pending", "Pending Invitations", offers.length], ["revoked", "Revoked", revoked.length],
  ];
  const metrics = [
    { label: "Active administrators", value: active.length, Icon: Users },
    { label: "Pending invitations", value: offers.length, Icon: Mail },
    { label: "Revoked administrators", value: revoked.length, Icon: UserMinus },
  ];
  const term = query.trim().toLowerCase();
  const people = (tab === "active" ? active : tab === "revoked" ? revoked : members)
    .filter(m => [m.name, m.email, m.owner ? "owner" : "administrator"].join(" ").toLowerCase().includes(term));
  const pending = offers.filter(i => i.email.toLowerCase().includes(term));
  const count = tab === "pending" ? pending.length : people.length;

  function open(state: DialogState) {
    origin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setFormError("");
    setDialog(state);
  }
  function close() {
    setDialog(null);
    if (invite) window.history.replaceState(null, "", window.location.pathname);
    requestAnimationFrame(() => (origin.current?.isConnected ? origin.current : inviteButton.current)?.focus());
  }
  function submit(action: DialogState["action"] | "resend", value: string) {
    if (locked.current || busy) return;
    locked.current = true;
    setFormError("");
    setNotice(null);
    start(async () => {
      try {
        const result = await manageTeam(action, value);
        if (result.kind === "error" && dialog) { setFormError(result.message); return; }
        if (dialog) close();
        if (action === "invite" || action === "reinvite") { setTab("pending"); setQuery(""); }
        setNotice(result);
      } catch {
        const message = "Connection interrupted. Refresh to check the result before retrying.";
        if (dialog) setFormError(message);
        else setNotice({ kind: "error", message });
      } finally { locked.current = false; }
    });
  }
  async function copy() {
    if (!location) return;
    try {
      await navigator.clipboard.writeText(location.link);
      setManual(false);
      setNotice({ kind: "success", message: "Invitation link copied. Only the invited Google account can accept." });
    } catch {
      setManual(true);
      setNotice({ kind: "warning", message: "Select and copy the link below.", retryId: "" });
    }
  }
  return <div className="team">
    <div className="desk-heading">
      <div><p className="technical">Administration</p><h1>Team Management <IndustrialStripes /></h1></div>
      <button ref={inviteButton} className="team-primary" disabled={busy} onClick={() => open({ action: "invite" })}>
        <MailPlus size={18} aria-hidden />Invite Admin
      </button>
    </div>
    <Link className="inline-flex min-h-11 items-center underline" href="/manage/dashboard/team/permissions" prefetch={false}>Registration permissions →</Link>
    <p>Manage organizer access. Invitations require acceptance by the invited Google account.</p>
    <dl className="desk-metrics">{metrics.map(({ label, value, Icon }) =>
      <div key={label}><dt><Icon size={19} aria-hidden />{label}</dt><dd>{value}</dd></div>)}</dl>
    {location?.local && <p className="team-note">Local development · This invitation link points to localhost. It won’t reach this app from another person’s device.</p>}
    {!location && <p className="team-note" role="alert">Set a valid APP_URL to send or copy invitation links.</p>}
    <div role="status" aria-live="polite">
      {notice && <div className="team-note" data-kind={notice.kind}>{notice.message}
        {notice.kind === "warning" && location && offers.some(i => i.id === notice.retryId) &&
          <div className="team-buttons">
            <button onClick={copy}>Copy Invitation Link</button>
            <button disabled={busy} onClick={() => submit("resend", notice.retryId)}>Retry Email</button>
          </div>}
      </div>}
    </div>
    {manual && location && <TextInput label="Invitation link" readOnly value={location.link} onFocus={e => e.target.select()} />}
    <section className="desk-panel" aria-label="Team directory" aria-busy={busy}>
      <div className="team-tools">
        <TextInput type="search" label="Search team" placeholder="Name, role or email" value={query} onChange={e => setQuery(e.target.value)} />
        <button disabled={busy} onClick={() => { setNotice(null); start(() => router.refresh()); }}>
          <RefreshCw size={16} aria-hidden />{busy ? "Working…" : "Refresh"}
        </button>
      </div>
      <div className="team-tabs" role="group" aria-label="Filter by status">
        {tabs.map(([key, label, amount]) => <button key={key} aria-pressed={key === tab}
          onClick={() => setTab(key)}>{label} <span className="technical">{amount}</span></button>)}
      </div>
      {!count && <PanelState>{term ? "No matches. Try another name or email." :
        tab === "pending" ? "No pending invitations." : tab === "revoked" ? "No revoked administrators." :
        "No active administrators. Invite an administrator to join the team."}</PanelState>}
      {tab === "pending" ? pending.map(offer => <article key={offer.id}>
        <div className="team-person"><Mail size={23} aria-hidden /><div><strong>{offer.email}</strong>
          <small>Administrator · Expires {offer.expiry}</small></div></div>
        <span className="desk-tag technical">Pending</span>
        <div className="team-buttons">
          <button disabled={!location || busy} onClick={copy}><Copy size={15} aria-hidden />Copy invitation link<span className="sr-only"> for {offer.email}</span></button>
          <button disabled={!location || busy} onClick={() => submit("resend", offer.id)}>Resend email<span className="sr-only"> to {offer.email}</span></button>
          <button disabled={busy} onClick={() => open({ action: "cancel", id: offer.id, label: offer.email })}>Cancel invitation<span className="sr-only"> for {offer.email}</span></button>
        </div>
      </article>) : people.map(member => {
        const label = member.email || member.name || "Administrator · " + member.id.slice(0, 8);
        return <article key={member.id}>
          <div className="team-person"><Avatar name={member.name || label} picture={member.picture} size={42} />
            <div><strong>{member.name || label}</strong>
              {member.name && member.email && <small>{member.email}</small>}
              <small>Member since {member.since}</small></div>
          </div>
          <span className="team-role technical" data-owner={member.owner}>
            {member.owner && <Crown size={16} aria-hidden />}{member.owner ? "Owner" : "Administrator"} · {member.active ? "Active" : "Revoked"}
          </span>
          {!member.owner && (member.invited ? <span className="technical">Reinvitation pending</span> :
            <button disabled={busy || (!member.active && !member.email)} onClick={() =>
              open({ action: member.active ? "revoke" : "reinvite", id: member.id, label })}>
              {member.active ? "Revoke access" : "Reinvite"}<span className="sr-only"> {label}</span>
            </button>)}
        </article>;
      })}
    </section>
    {dialog && <Confirm state={dialog} pending={busy} error={formError} close={close} submit={submit} />}
  </div>;
}
