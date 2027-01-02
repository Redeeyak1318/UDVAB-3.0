"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { Select, TextInput } from "@/components/ui";
import { team } from "@/components/dashboard/navigation";
import { capabilities, scopeFor, type Scope, type Access } from "@/lib/registration-foundation";
import { saveAccess } from "./actions";

type Props={target:string;name:string;access:Access;events:{id:string;title:string;slug:string}[]};
const labels={none:"No access",assigned:"Assigned events",global:"All events"};
export function AccessEditor({target,name,access,events}:Props) {
  const [base]=useState(access);
  const [scopes,setScopes]=useState<Record<string,Scope>>(()=>Object.fromEntries(capabilities.map(([key])=>[key,scopeFor(base,key)])));
  const [ids,setIds]=useState(base.events);
  const [query,search]=useState("");
  const [review,setReview]=useState(false);
  const [busy,start]=useTransition();
  const [message,report]=useState("");
  const router=useRouter();
  const stale=base.revision!==access.revision;
  const assigned=Object.values(scopes).includes("assigned");
  const global=Object.values(scopes).includes("global");
  const selected=assigned ? ids : [];
  const changed=capabilities.some(([key])=>scopeFor(base,key)!==scopes[key]) ||
    selected.length!==base.events.length || selected.some(id=>!base.events.includes(id));
  function reset() {
    setScopes(Object.fromEntries(capabilities.map(([key])=>[key,"none" as const])));
    setIds([]); report("");
  }
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!changed || stale || busy) return;
    if (!review) {
      if (assigned && !selected.length) { report("Select at least one assigned event."); return; }
      report(""); setReview(true); return;
    }
    const form=new FormData(e.currentTarget);
    for (const [key] of capabilities) form.set(key,scopes[key]);
    for (const id of selected) form.append("event",id);
    start(async()=>{
      try {
        const issue=await saveAccess(target,base.revision,form);
        if (issue) report(issue);
        else router.replace(team+"/permissions?saved=1");
      } catch {report("Save not confirmed. Reopen the administrator to check current permissions.");}
    });
  }
  return <form className="ops-edit" onSubmit={submit}>
    <fieldset disabled={busy}>
      <section className="desk-panel ops-fields">
        <h2>{review?"Review changes":"Capabilities"} · {name}</h2>
        <p className="ops-wide ops-note">Policy management, approved mapping, synchronization and participant records are operational. Corrections, decisions, payments, exports and notifications each require View registrations plus their own grant. Attendance alone permits scanning and manual check-in. Add View registrations for the directory and Export records for attendance CSV. Global grants include future events.</p>
        {capabilities.map(([key,label,help])=><div key={key}>
          {review ? <p><strong>{label}</strong><br/>{labels[scopeFor(base,key)]} → {labels[scopes[key]]}</p> :
            <Select label={label} value={scopes[key]} onChange={e=>{
              const value=e.target.value;
              if (value==="none" || value==="global" || value==="assigned") setScopes({...scopes,[key]:value});
            }}>
              {Object.entries(labels).map(([value,text])=><option key={value} value={value}>{text}</option>)}
            </Select>}
          <p className="ops-help">{help}</p>
        </div>)}
      </section>
      {(assigned || (review && base.events.length>0)) && <section className="desk-panel ops-fields">
        <h2>Assigned events</h2>
        {!review && <div className="ops-wide"><TextInput label="Find an event" type="search" value={query} onChange={e=>search(e.target.value)}/></div>}
        {!events.length && <p>No events available for assignment.</p>}
        {events.map(event=>{
          const before=base.events.includes(event.id), after=selected.includes(event.id);
          const title=event.title+" / "+event.slug;
          if (review) return (before || after) && <p key={event.id}><strong>{after ? before?"Keep":"Add":"Remove"}</strong> · {title}</p>;
          if (!title.toLowerCase().includes(query.toLowerCase().trim())) return null;
          return <label key={event.id} className="ops-check"><input type="checkbox" checked={after}
            onChange={()=>setIds(after?ids.filter(id=>id!==event.id):[...ids,event.id])}/>{title}</label>;
        })}
      </section>}
    </fieldset>
    <aside className="desk-panel ops-publish">
      <h2>{review?"Confirm access":"Event scope"}</h2>
      <p>{selected.length} assigned events. All assigned-only capabilities use this list.</p>
      {review ? <>
        <label className="ops-check"><input required type="checkbox" name="confirmed" value="yes"/>I confirm these permissions for {name}.</label>
        {global && <label className="ops-check"><input required type="checkbox" name="broad" value="yes"/>I approve global access for the listed capabilities, including future events.</label>}
        <button type="button" disabled={busy} onClick={()=>setReview(false)}>Back to editing</button>
      </> : <button type="button" onClick={reset}>Reset all permissions</button>}
      <p role="status">{stale?"Permissions changed. Reopen this administrator before saving.":message}</p>
      <button className="button" disabled={!changed || stale || busy}>{busy?"Saving…":review?"Save permissions":"Review changes"}</button>
      <Link href={team+"/permissions"}>Choose administrator</Link>
    </aside>
  </form>;
}
