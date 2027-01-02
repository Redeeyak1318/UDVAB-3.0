import { CalendarClock, CalendarDays, CheckCheck, ClipboardPen, FilePlus2, MailPlus,
  Megaphone, Newspaper, TicketCheck, UserPlus, Users, type LucideIcon } from "lucide-react";
import { IndustrialStripes } from "@/components/ui";
import Link from "next/link";
import { team, registrations, updates as updatePath, schedule as schedulePath, events as eventPath } from "./navigation";
import { categories } from "@/types/announcement";
import { site } from "@/config/site";
import type { dashboardOverview, Result } from "@/services/dashboard";
import { PanelState } from "./States";

const date = new Intl.DateTimeFormat("en-IN", { timeZone: site.timeZone, dateStyle: "full" });
const timestamp = new Intl.DateTimeFormat("en-IN", { timeZone: site.timeZone, dateStyle: "medium", timeStyle: "short" });
const categoryLabels = new Map<string, string>(Object.entries(categories));

function Stamp({ value }: { value: string }) {
  return <time className="technical" dateTime={value}>{timestamp.format(Date.parse(value))} IST</time>;
}

type Metric = [string, Result<number>, LucideIcon];
function Metrics({ items }: { items: Metric[] }) {
  return <dl className="desk-metrics">
    {items.map(([label, result, Icon]) => <div key={label}>
      <dt><Icon size={19} aria-hidden />{label}</dt>
      <dd data-error={!!result.error}>{result.error ?? result.value}</dd>
    </div>)}
  </dl>;
}

const actions = new Map<string, string>([
  ["registration_permissions.update","Registration permissions updated"],
  ["registration_forms.create_approve","Form connection approved"],
  ["registration_forms.restore_approve","Form connection restored"],
  ["registration_export.generated","Registration export generated"],
  ["registration_decisions.manual_approval","Manual approval"],
  ["registration_decisions.automatic_approval","Automatic approval"],
  ["registration_decisions.registration_rejected","Registration rejected"],
  ["registration_decisions.decision_reopened","Decision reopened"],
  ["registration_decisions.payment_verified","Payment verified"],
  ["registration_decisions.payment_rejected","Payment rejected"],
  ["registration_decisions.payment_reversed","Payment reversed"],
  ["registration_decisions.allocated","Allocated"],
  ["registration_decisions.waitlisted","Waitlisted"],
  ["registration_decisions.automatic_promotion","Automatic promotion"],
  ["registration_decisions.manual_promotion","Manual promotion"],
  ["registration_decisions.administrative_withdrawal","Administrative withdrawal"],
  ["registration_decisions.withdrawal_accepted","Withdrawal accepted"],
  ["registration_decisions.withdrawal_declined","Withdrawal declined"],
  ["registration_decisions.reinstated_for_review","Reinstated for review"],
  ["registration_decisions.material_reconsideration","Material reconsideration"],
  ["registration_records.organizer_correction","Registration corrected"],
  ["registration_records.proposal_accepted","Response edit accepted"],
  ["registration_records.proposal_rejected","Response edit rejected"],
  ["registration_records.pair_duplicate","Duplicate linked"],
  ["registration_records.pair_distinct","Entries marked distinct"],
  ["registration_records.pair_reopen","Contact review reopened"],
  ["registration_sync.manual","Incremental sync started"],
  ["registration_sync.backfill","Historical import started"],
  ["registration_sync.retry","Sync retry initiated"],
  ["registration_sync.completed","Registration scan completed"],
  ["registration_sync.failed","Registration scan failed"],
  ["registration_sync.conflict","Registration configuration changed"],
  ["registration_sync.interrupted","Registration scan interrupted"],
  ["registration_forms.activate","Form activated"],
  ["registration_forms.replace","Form replaced"],
  ["registration_forms.archive","Form disconnected"],
  ["registration_forms.confirm","Mapping confirmed"],
  ["registration_forms.structure_review","Form structure changed"],
  ["registration_forms.draft","Mapping draft saved"],
  ["registration_forms.refresh","Form checked"],
  ["registration_forms.failure","Form check failed"],
  ["registration_settings.update","Registration policy updated"],
  ["admin_members.bootstrap", "Initial owner assigned"], ["admin_members.insert", "Administrator added"],
  ["admin_members.role_change", "Organizer role changed"], ["admin_members.revoke", "Administrator access revoked"],
  ["admin_members.restore", "Administrator access restored"], ["admin_invitations.invite", "Administrator invited"],
  ["admin_invitations.accept", "Invitation accepted"], ["admin_invitations.revoke", "Invitation revoked"],
  ["ownership_transfers.initiate", "Ownership transfer initiated"], ["ownership_transfers.cancel", "Ownership transfer cancelled"],
  ["ownership_transfers.accept", "Ownership transferred"],
]);
for (const [table, label] of Object.entries({ events: "Event", schedule_activities: "Activity", announcements: "Announcement", site_settings: "Website setting" })) {
  for (const [key, verb] of Object.entries({ insert: "created", update: "edited", delete: "deleted", publication_change: "publication changed" })) {
    actions.set(table + "." + key, label + " " + verb);
  }
}

function QuickActions({ owner }: { owner: boolean }) {

  return <section className="desk-panel">
    <h2>Quick actions</h2>
    <div className="desk-quick"><Link href={eventPath + "/new"} prefetch={false}><FilePlus2 size={18} aria-hidden />Create Event</Link>
      <Link href={schedulePath} prefetch={false}><CalendarClock size={18} aria-hidden />Manage Schedule</Link>
      <Link href={registrations} prefetch={false}><TicketCheck size={18} aria-hidden />Manage Registrations</Link>
      <Link href={updatePath + "/new"} prefetch={false}><Megaphone size={18} aria-hidden />Publish Update</Link>{owner && <Link href={team + "?invite=1"} prefetch={false}><UserPlus size={18} aria-hidden />Invite Admin</Link>}</div>
  </section>;
}

export function Overview({ data, name, formSummary, submissions, records, notifications, exportsEnabled, attendance }: { attendance:boolean; notifications:boolean;exportsEnabled:boolean; records:boolean; submissions:number|null; formSummary:{total:number;ready:number}|null; data: Awaited<ReturnType<typeof dashboardOverview>>; name: string }) {
  const { total, live, drafts, open, upcoming, announcements, admin, events, updates } = data;
  const metrics: Metric[] = [
    ["Total events", total, CalendarDays], ["Published events", live, CheckCheck],
    ["Draft events", drafts, ClipboardPen], ["Events accepting registrations", open, TicketCheck],
    ["Published announcements", announcements, Newspaper], ["Upcoming events", upcoming, CalendarClock],
  ];
  if (admin) metrics.push(["Active admins", admin.admins, Users], ["Pending invitations", admin.invites, MailPlus]);
  return <>
    <div className="desk-heading">
      <div><p className="technical">Welcome, {name}</p><h1>Overview <IndustrialStripes /></h1></div>
      <time className="technical" dateTime={data.now}>{date.format(Date.parse(data.now))} · IST</time>
    </div>
    <Metrics items={metrics} />
    {attendance&&<p className="technical"><Link href={registrations} prefetch={false}>Attendance · Choose an event →</Link></p>}
    {records&&<p className="technical"><Link href={registrations} prefetch={false}>Records and decisions{notifications&&' · Notifications'}{exportsEnabled&&' · Exports'} · Choose an event →</Link></p>}
    {submissions!==null && <p className="technical"><Link href={registrations} prefetch={false}>Imported submissions · {submissions} across authorized events →</Link></p>}
    {formSummary && <p className="technical"><Link href={registrations} prefetch={false}>
      Google Forms · {formSummary.ready} mappings ready at last check / {formSummary.total} authorized events →
    </Link></p>}
    <div className="desk-panels">
      <section className="desk-panel">
        <h2>Upcoming events</h2>
        {events.value?.length ? <ul>{events.value.map((item, i) =>
          <li key={i}><div><strong>{item.title}</strong><Stamp value={item.starts_at} />
            {item.venue && <p>{item.venue}</p>}</div><span className="desk-tag technical">Published</span></li>
        )}</ul> : <PanelState error={events.error}>{total.value === 0 ? "No events have been created yet." :
          "No published events with confirmed upcoming times."}</PanelState>}
      </section>
      <section className="desk-panel">
        <h2>Recent updates</h2>
        <Link href={updatePath+"?automatic=1"} prefetch={false}>Automatic drafts awaiting review · {data.automatic.error ?? data.automatic.value} →</Link>
        {updates.value?.length ? <ul>{updates.value.map(item =>
          <li key={item.id}><div><strong><Link href={updatePath+"/"+item.id+"/preview"} prefetch={false}>{item.title}</Link></strong><Stamp value={item.updated_at} />
            <p>{categoryLabels.get(item.category) ?? item.category}</p></div>
            <span className="desk-tag technical">{item.publication_status}</span></li>
        )}</ul> : <PanelState error={updates.error}>No announcements have been created yet.</PanelState>}
      </section>
      {admin && <section className="desk-panel">
        <h2>Recent activity</h2>
        {admin.activity?.length ? <ul>{admin.activity.map((item, i) =>
          <li key={i}><div><strong>{actions.get(item.action) ?? "Organizer activity"}</strong>
            <Stamp value={item.time} /></div><span className="technical">{item.actor}</span></li>
        )}</ul> : <PanelState error={admin.error}>No activity recorded yet.</PanelState>}
      </section>}
      <QuickActions owner={!!admin} />
    </div>
  </>;
}
