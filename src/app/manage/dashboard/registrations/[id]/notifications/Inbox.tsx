"use client";
import Link from "next/link";
import {useState,useTransition} from "react";
import {registrations} from "@/components/dashboard/navigation";
import {displayTime} from "@/lib/events/management";
import {statuses,kinds,explanations,type Queue} from "@/lib/registration-notifications";
import {Unavailable} from "../records/Unavailable";
import {processMessage,queuePage} from "./actions";

export function Inbox({id,initial}:{id:string;initial:Queue}){
  const [data,show]=useState(initial);
  const [q,set]=useState({page:1,kind:"",status:""});
  const [message,report]=useState("");
  const [denied,deny]=useState(false);
  const [busy,start]=useTransition();
  function load(next:typeof q,retry?:string|null){
    if(busy) return;
    if(retry!==undefined&&!window.confirm(retry?"Retry this failed notification once?":"Process the next eligible message in this event, regardless of filters? Gmail may send a real email.")) return;
    start(async()=>{
      try{
        const status=retry===undefined?"":await processMessage(id,retry);
        const result=await queuePage(id,next.page,next.kind,next.status);
        if(result==="denied"||status==="denied"){deny(true);return;}
        if(typeof result==="string"){report(explanations.error);return;}
        set(next);show(result);report(status?explanations[status]??explanations.error:"");
      }catch{report(explanations.error);}
    });
  }
  if(denied) return <Unavailable status="denied"/>;
  return <>
    <header className="ops-bar"><h1>Notifications</h1><Link prefetch={false} href={registrations+"/"+id+"/records"}>Records</Link></header>
    <h2>{data.title}</h2>
    <dl className="ops-counts">{Object.entries(statuses).map(([k,label])=><div key={k}><dt>{label}</dt><dd>{data.counts[k]??0}</dd></div>)}</dl>
    <p className="ops-help">Only confirmed leaders and individual registrants with a verified linked account qualify. Imported addresses stay blocked. Gmail acceptance does not confirm inbox delivery.</p>
    <fieldset disabled={busy}>
      <div className="record-grid">
        <label>Notification type<select value={q.kind} onChange={e=>load({...q,page:1,kind:e.target.value})}><option value="">All types</option>
          {Object.entries(kinds).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <label>Delivery status<select value={q.status} onChange={e=>load({...q,page:1,status:e.target.value})}><option value="">All states</option>
          {Object.entries(statuses).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <div className="ops-bar"><button onClick={()=>load(q)}>Refresh</button>
          <button className="button" disabled={!data.counts.queued} onClick={()=>load(q,null)}>Process next</button></div>
      </div>
      <p role="status">{busy?"Working…":message}</p>
      {!data.rows.length&&<p>No notifications on this page.</p>}
      {data.rows.map(row=><article className="record-row" key={row.id}>
        <div><strong>{row.kinds.map(k=>kinds[k]).join(" · ")}</strong><p>{displayTime(row.created)}</p></div>
        <div>{statuses[row.status]} {row.recipient}<p>Attempts · {row.attempts}/3</p>{row.latest&&displayTime(row.latest)}</div>
        <div>{row.error&&<p>{explanations[row.error]}</p>}
          {row.retry&&<button onClick={()=>load(q,row.id)}>Retry email</button>}</div>
      </article>)}
      <nav className="ops-bar" aria-label="Notification pages"><button disabled={q.page===1} onClick={()=>load({...q,page:q.page-1})}>Previous</button>
        Page {q.page} · {data.total} results<button disabled={q.page*12>=data.total} onClick={()=>load({...q,page:q.page+1})}>Next</button></nav>
    </fieldset>
  </>;
}
