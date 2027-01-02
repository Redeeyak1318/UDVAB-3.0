import Link from "next/link";
import {notFound} from "next/navigation";
import {IndustrialStripes} from "@/components/ui";
import {registrations} from "@/components/dashboard/navigation";
import {displayTime} from "@/lib/events/management";
import {recovery} from "@/lib/google/sync";
import {syncView} from "@/services/registration-sync";
import {Controls} from "./Controls";
import "./sync.css";

export const metadata={title:"Registration sync | UDVAB 3.0"};
export const maxDuration=120;
const when=(time?:string|null)=>time?displayTime(time):"Never";

export default async function SyncPage({params,searchParams}:PageProps<"/manage/dashboard/registrations/[id]/sync">) {
  const {id}=await params;
  const raw=(await searchParams).page;
  const page=typeof raw==="string" && /^[1-9]\d{0,5}$/.test(raw)?Number(raw):1;
  const view=await syncView(id,page);
  if (!view) notFound();
  const path=registrations+"/"+id;
  const current=view.control;
  return <div className="sync-workspace">
    <header className="ops-bar"><h1>Registration sync <IndustrialStripes/></h1>
      <Link href={registrations}>Registrations</Link>
      {view.preview && <Link href={path+"/records"} prefetch={false}>Participant records</Link>}
      {view.mapping && <Link href={path+"/form"}>Form mapping</Link>}
    </header>
    <section className="desk-panel">
      <h2>{view.title}</h2>
      {view.operate && <p>{view.form??"No active form"} · {view.ready?"Mapping ready for live check":"Check form configuration"}</p>}
      <dl className="ops-counts">
        <div><dt>Imported submissions</dt><dd>{view.total}</dd></div>
        <div><dt>Review required</dt><dd>{view.review}</dd></div>
      </dl>
      <p className="ops-help">All event sources. One submission per response, including teams. These counts do not indicate approval or confirmed attendance.</p>
      {view.operate && <><p>Current source · {current?.leased?"Processing":current?.outcome==="running"?"Awaiting continuation":current?.outcome??"No runs"}</p>
        <p>Last attempt · {when(current?.attempted)} / Last success · {when(view.last)}</p></>}
    </section>
    {view.operate && <Controls id={id} control={current} ready={view.ready} baseline={!!view.last} owner={view.owner}/>}
    {view.history && <section className="desk-panel">
      <h2>Recent runs</h2>
      <p className="ops-help">Latest 20 across event sources, in IST. Examined counts distinct response observations per run. Skipped includes unchanged, older and protected records or conflicts. Review overlaps these totals. Failures count unresolved observations for this connection at the last attempt. Transport failures appear separately.</p>
      {!view.history.length && <p>No synchronization attempts yet.</p>}
      {view.history.map(run=><article key={run.id}>
        <p className="technical">{run.kind==="backfill"?"Historical":"Incremental"} · {run.outcome==="running"?"Unfinished":run.outcome} · {run.current_source?"Current source":"Previous source"}</p>
        <p>{when(run.started)} · {run.pages} pages · {run.retries} retries</p>
        <p>Examined {run.examined} · New {run.added} · Updated {run.edited} · Skipped {run.skipped} · Review {run.flagged} · Failures {run.failures}</p>
        {run.error && <p className="ops-note">{recovery[run.error]??"Review this run before retrying."}</p>}
      </article>)}
    </section>}
    {view.records && <section className="desk-panel">
      <h2>Submission preview</h2>
      <p className="ops-help">Original mapped information only. Submitted identities and later edits require review. Team sizes count reported members including the leader.</p>
      {!view.records.length && <p>No submissions on this page.</p>}
      {view.records.map(row=><article key={row.id}>
        <p className="technical">Reference · {row.id}</p>
        <strong>{row.label||"Name unavailable"}</strong>
        <p>{row.email??"Email unavailable"} · Reported size {row.size??"unknown"} · {when(row.submitted)}</p>
        <p>Import · {row.state} {row.reasons?.map(reason=>reason.replaceAll("_"," ")).join(" · ")}</p>
      </article>)}
      <nav className="ops-bar" aria-label="Submission pages">
        {page>1 && <Link prefetch={false} href={path+"/sync?page="+(page-1)}>Previous</Link>}
        Page {page}
        {page*10<view.total && <Link prefetch={false} href={path+"/sync?page="+(page+1)}>Next</Link>}
        <Link prefetch={false} href={path+"/sync"}>Latest submissions</Link>
      </nav>
    </section>}
  </div>;
}
