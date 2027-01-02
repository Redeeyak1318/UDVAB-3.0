"use client";
import {ToolLinks} from "@/components/dashboard/ToolLinks";
import type {Tools} from "@/services/registration-tools";

import Link from "next/link";
import {useState,useTransition} from "react";
import {registrations} from "@/components/dashboard/navigation";
import {displayTime} from "@/lib/events/management";
import {defaults,human,type DirectoryData,type Query} from "@/lib/registration-records";
import {searchRecords} from "./actions";
import {Unavailable} from "./Unavailable";

const filters=[
  ["review","Review",{"":"All records",attention:"Needs attention",identity:"Identity review only"}],
  ["type","Registration",{"":"All types",team:"Team",individual:"Individual"}],
  ["duplicates","Contact matches",{"":"All decisions",review:"Needs review",duplicate:"Duplicate",primary:"Primary",distinct:"Distinct"}],
  ["pending","Pending corrections",{"":"Any",yes:"Pending",no:"None"}],
  ["members","Members",{"":"Any",missing:"Incomplete",complete:"Complete"}],
  ["sort","Order",{"":"Newest submission",oldest:"Oldest submission",updated:"Recently updated",firstUpdate:"Least recently updated"}]
] as const;

export function Directory({id,initial,access}:{access?:Tools;id:string;initial:DirectoryData}) {
  const [current,setCurrent]=useState({initial,data:initial,query:defaults});
  const [draft,setDraft]=useState(defaults);
  const [error,report]=useState("");
  const [busy,start]=useTransition();
  const {data,query}=current.initial===initial?current:{data:initial,query:defaults};
  function load(next:Query) {
    start(async()=>{
      try {
        const result=await searchRecords(id,next);
        if (typeof result==="string") {report(result);return;}
        setCurrent({initial,data:result,query:next});setDraft(next);report("");
      } catch {report("error");}
    });
  }
  if (error==="denied") return <Unavailable status={error}/>;
  return <>
    <header className="ops-bar"><h1>Participant records</h1><ToolLinks id={id} access={access}/><Link prefetch={false} href={registrations+"/"+id+"/decisions"}>Decisions</Link><Link prefetch={false} href={registrations}>Registrations</Link></header>
    <h2>{data.title}</h2>
    <dl className="ops-counts">{Object.entries({"Submissions":data.total,"Needs attention":data.attention,"Open matches":data.duplicates,"Pending edits":data.pending}).map(([name,n])=>
      <div key={name}><dt>{name}</dt><dd>{n}</dd></div>)}</dl>
    <p className="ops-help">Each team counts once. Attention includes open matches, incomplete data, pending changes and import conflicts. Identity remains unverified separately.</p>
    <form className="desk-panel" onSubmit={e=>{e.preventDefault();load({...draft,page:1});}}>
      <fieldset disabled={busy} className="record-grid">
        <label className="record-wide">Reference, participant, team, email or phone
          <input type="search" maxLength={100} autoComplete="off" value={draft.search} onChange={e=>setDraft({...draft,search:e.target.value})}/></label>
        {filters.map(([key,title,choices])=><label key={key}>{title}
          <select value={draft[key]} onChange={e=>setDraft({...draft,[key]:e.target.value})}>
            {Object.entries(choices).map(([v,label])=><option key={v} value={v}>{label}</option>)}
          </select></label>)}
        <div className="ops-bar record-wide"><button className="button">Apply filters</button>
          <button type="button" onClick={()=>load(defaults)}>Clear filters</button></div>
      </fieldset>
    </form>
    <p role="status">{busy?"Loading…":error?"Search failed. Apply filters to retry.":data.count+" matching records"}</p>
    {!error&&<section aria-label="Results" aria-busy={busy}>
      {!data.rows.length&&<p>{data.total?"No matching submissions on this page.":"No available submissions yet."}</p>}
      {data.rows.map(row=><article className="record-row" key={row.id}>
        <div><Link prefetch={false} href={registrations+"/"+id+"/records/"+row.id}>{row.label||"Name missing"}</Link>
          <p className="technical">{row.id}</p>{human(row.kind)} · {row.size} reported</div>
        <div>Submitted · {displayTime(row.submitted)}<br/>Updated · {displayTime(row.updated)}</div>
        <div>{row.attention?"Needs attention":"Identity review only"}{row.incomplete&&" · Incomplete members"}
          {row.pending&&" · Pending correction"}{row.matches.map(x=>" · "+human(x))}</div>
      </article>)}
      <nav aria-label="Registration pages" className="ops-bar">
        <button disabled={busy||query.page===1} onClick={()=>load({...query,page:query.page-1})}>Previous</button>
        Page {query.page} of {Math.max(1,Math.ceil(data.count/12))}
        <button disabled={busy||query.page*12>=data.count} onClick={()=>load({...query,page:query.page+1})}>Next</button>
      </nav>
    </section>}
  </>;
}
