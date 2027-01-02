"use client";

import {useRef,useState,useTransition} from "react";
import {useRouter} from "next/navigation";
import type {Control,SyncMode} from "@/lib/google/sync";
import {syncBatch} from "./actions";

export function Controls({id,control,owner,baseline,ready}:{id:string;control:Control|null;owner:boolean;baseline:boolean;ready:boolean}) {
  const router=useRouter();
  const lock=useRef(false);
  const [busy,start]=useTransition();
  const [message,setMessage]=useState("");
  const blocked=busy || !ready || !control || control.leased;
  const restricted=control?.kind==="backfill" && !owner;
  function run(mode:SyncMode) {
    if (!control || blocked || lock.current) return;
    if (mode==="backfill" && !window.confirm("Import all historical responses from this form, including submissions before registration opened? Existing records are retained. This replaces any unfinished scan.")) return;
    lock.current=true;
    start(async()=>{
      try {
        setMessage(await syncBatch(id,mode,control.revision,control.ticket));
      } catch {setMessage("Connection interrupted. Refresh to check the last committed page.");}
      finally {lock.current=false;router.refresh();}
    });
  }
  return <section className="desk-panel" aria-busy={busy}>
    <h2>Manual synchronization</h2>
    {!baseline && <p className="ops-note">The Owner must complete a historical import before incremental sync is available.</p>}
    {control && control.unresolved>0 && <p className="ops-note">
      {control.unresolved} unresolved observations. Valid pages are retained. The successful checkpoint stays unchanged until reconciliation.
    </p>}
    {control?.leased && <p>A page is in progress. After interruption wait up to two minutes, then refresh to recover.</p>}
    {control?.resume && restricted && <p>Only the Owner can resume a historical import.</p>}
    <p className="ops-help">One page per action. Sync now overlaps the last successful scan by ten minutes. Historical import scans the entire form for older changes.</p>
    <div className="ops-bar">
      <button className="button" disabled={blocked || !baseline || control?.resume} onClick={()=>run("manual")}>Sync now</button>
      {control?.resume && !restricted && <button className="button" disabled={blocked} onClick={()=>run("resume")}>
        {control.outcome==="running"?"Continue scan":"Retry"}</button>}
      {owner && <button disabled={blocked} onClick={()=>run("backfill")}>Historical import</button>}
      <button disabled={busy} onClick={()=>start(()=>{setMessage("");router.refresh();})}>Refresh</button>
    </div>
    <p role="status">{busy?"Checking the current run…":message}</p>
  </section>;
}
