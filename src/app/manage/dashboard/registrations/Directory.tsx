"use client";
import {ToolLinks} from "@/components/dashboard/ToolLinks";
import type {Tools} from "@/services/registration-tools";


import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { IndustrialStripes, Select, TextInput } from "@/components/ui";
import { PublicationRefresh } from "@/components/dashboard/PublicationRefresh";
import { RowActions } from "@/components/dashboard/RowActions";
import { registrations, events } from "@/components/dashboard/navigation";
import { displayTime, posterSource, publicationLabels, type ManagedRow } from "@/lib/events/management";
import { feeLabel, participationLabel } from "@/lib/events/registration";
import { registrationLabels } from "@/types/event";
import { Poster } from "../events/Poster";
import { updateRegistration } from "./actions";

const defaults = {q:"",category:"",status:"",sort:"date"};
const pageSize = 10;
function compareTime(a:string|null,b:string|null) {
  return (a ? Date.parse(a) : Infinity) - (b ? Date.parse(b) : Infinity);
}
function Menu({item,busy,act,policy,form,count,records,access}:{access?:Tools;records:boolean;count?:number;form?:string;policy:boolean;item:ManagedRow;busy:boolean;act:(row:ManagedRow,mode:string,label:string)=>void}) {
  return <RowActions title={item.title}>
    <Link href={registrations+"/"+item.id+"/edit"} prefetch={false}>Edit settings</Link>
    <ToolLinks id={item.id} access={access}/>
    {records && <Link href={registrations+"/"+item.id+"/decisions"} prefetch={false}>Registration decisions</Link>}
    {records && <Link href={registrations+"/"+item.id+"/records"} prefetch={false}>Participant records</Link>}
    {count!==undefined && <Link href={registrations+"/"+item.id+"/sync"} prefetch={false}>Registration sync</Link>}
    {form && <Link href={registrations+"/"+item.id+"/form"} prefetch={false}>Form mapping</Link>}
    {policy && <Link href={registrations+"/"+item.id+"/policy"} prefetch={false}>Registration policy</Link>}
    <Link href={events+"/"+item.id+"/preview"} prefetch={false}>Preview event</Link>
    {item.effective==="published" && !item.schedule_override && item.registration_required!==false && item.registration!=="open" &&
      <button disabled={busy} onClick={()=>act(item,"open","Open registration")}>Open now</button>}
    {item.registration_status_override!=="closed" &&
      <button disabled={busy} onClick={()=>act(item,"closed","Close registration")}>Close registration</button>}
    {item.registration_status_override &&
      <button disabled={busy} onClick={()=>act(item,"automatic","Restore automatic mode")}>Restore automatic</button>}
  </RowActions>;
}

type Props = {tools:Record<string,Tools>;records:string[];counts:Record<string,number>|null;forms:Record<string,string>|null;policies:string[]|null;items:ManagedRow[];now:number;next:number|null;saved:boolean};
export function Directory({items,now,next,saved,policies,forms,counts,records,tools}:Props) {
  const router = useRouter();
  const [filters,setFilters] = useState(defaults);
  const [page,setPage] = useState(1);
  const [message,report] = useState(saved ? "Registration settings saved." : "");
  const [busy,start] = useTransition();
  function change(patch:Partial<typeof defaults>) {
    setFilters({...filters,...patch});
    setPage(1);
  }
  function act(item:ManagedRow,mode:string,label:string) {
    if (busy || !window.confirm(label+" for "+item.title+"?")) return;
    start(async()=>{
      try {
        const result = await updateRegistration(item.id,item.updated_at,mode);
        report(result.message);
      } catch {report("Save not confirmed. Refresh before retrying.");}
    });
  }
  const published = items.filter(i=>i.effective==="published");
  const metrics:[string,number][] = [
    ["Public events",published.length],
    ["Open",published.filter(i=>i.registration==="open").length],
    ["Upcoming",published.filter(i=>i.registration==="coming-soon").length],
    ["Closed",published.filter(i=>["closed","cancelled","full"].includes(i.registration)).length],
    ["Unconfirmed",published.filter(i=>i.registration==="tba").length],
    ["Not required",published.filter(i=>i.registration==="not-required").length]
  ];
  const categories = [...new Set(items.map(i=>i.category))].sort();
  const rows = items.filter(i=>(!filters.category || i.category===filters.category) &&
    (!filters.status || i.registration===filters.status) &&
    [i.title,i.category,i.venue].join(" ").toLowerCase().includes(filters.q.trim().toLowerCase()))
    .sort((a,b)=>{
      const order = filters.sort==="deadline" ? compareTime(a.registration_deadline,b.registration_deadline) :
        filters.sort==="updated" ? compareTime(b.updated_at,a.updated_at) :
        filters.sort==="date" ? compareTime(a.starts_at,b.starts_at) : 0;
      return order || a.title.localeCompare(b.title,"en-IN") || a.id.localeCompare(b.id,"en-IN");
    });
  const pages=Math.max(1,Math.ceil(rows.length/pageSize)), current=Math.min(pages,page);
  return <>
    <PublicationRefresh at={next} serverNow={now}/>
    <header className="ops-bar"><h1>Registrations <IndustrialStripes /></h1>
      <button disabled={busy} onClick={()=>start(()=>router.refresh())}>Refresh</button></header>
    {policies===null && <p className="ops-note" role="alert">Policy access unavailable. Registration settings are still available.</p>}
    <dl className="ops-counts">{metrics.map(([label,count])=><div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
    <p className="ops-help">Counts cover public events only. Closed includes full and cancelled events. The directory includes private events for setup. All times are in IST.</p>
    {counts && Object.keys(counts).length>0 && <p className="ops-note">Imported submissions · {Object.values(counts).reduce((a,b)=>a+b,0)} across authorized events. Each team counts once.</p>}
    {counts===null && <p role="alert">Submission counts unavailable. Refresh to retry.</p>}
    {forms===null ? <p className="ops-note">Form status unavailable. Refresh to retry.</p> :
      Object.keys(forms).length>0 && <p className="ops-note">Google Forms · {Object.values(forms).filter(x=>x.startsWith("Ready to sync")).length} ready to sync across {Object.keys(forms).length} authorized events. Mapping readiness only. Check Google separately for submission availability.</p>}
    <section className="desk-panel" aria-label="Registration settings by event" aria-busy={busy}>
      <div className="ops-filters">
        <TextInput label="Search events" type="search" placeholder="Title, category or venue" value={filters.q} onChange={e=>change({q:e.target.value})}/>
        <Select label="Category" value={filters.category} onChange={e=>change({category:e.target.value})}>
          <option value="">All categories</option>{categories.map(key=><option key={key}>{key}</option>)}</Select>
        <Select label="Registration" value={filters.status} onChange={e=>change({status:e.target.value})}>
          <option value="">All statuses</option>{Object.entries(registrationLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select>
        <Select label="Sort by" value={filters.sort} onChange={e=>change({sort:e.target.value})}>
          <option value="date">Event date</option><option value="deadline">Deadline</option>
          <option value="title">Title</option><option value="updated">Recently updated</option></Select>
        <button onClick={()=>change(defaults)}>Clear filters</button>
      </div>
      <p className="ops-bar" role="status">{busy?"Updating…":message} {rows.length} events</p>
      {!rows.length && <p className="ops-note">{items.length?"No events match these filters.":"Create an event to configure registration."}</p>}
      {rows.slice((current-1)*pageSize,current*pageSize).map(item=>
        <article className="ops-row" key={item.id}>
          <Poster src={posterSource(item)} alt={item.poster_alt ?? ""}/>
          <div><p className="technical">{item.category}</p>
            <h2><Link href={registrations+"/"+item.id+"/edit"} prefetch={false}>{item.title}</Link></h2>
            <p>{displayTime(item.starts_at)}</p><small>{item.venue || "Venue TBA"}</small></div>
          <div><strong>{feeLabel({registrationFee:item.registration_fee,feeBasis:item.fee_basis})}</strong>
            <p>{participationLabel({participationType:item.participation_type,minimumTeamSize:item.minimum_team_size,maximumTeamSize:item.maximum_team_size})}</p>
            <small>Deadline · {item.registration_deadline ? displayTime(item.registration_deadline) : "Not set"}</small></div>
          <div><span className="desk-tag technical">Event · {publicationLabels[item.effective]}</span>
            <p>{registrationLabels[item.registration]}</p>
            <small>{item.schedule_override || (item.registration_status_override ? "Manual" : "Automatic")}</small>
            {records.includes(item.id)&&<p><Link className="underline" prefetch={false} href={registrations+"/"+item.id+"/records"}>Participant records</Link> · <Link className="underline" prefetch={false} href={registrations+"/"+item.id+"/decisions"}>Decisions</Link></p>}{(tools[item.id]?.attendance||tools[item.id]?.download||tools[item.id]?.notify)&&<div className="ops-bar underline"><ToolLinks id={item.id} access={tools[item.id]}/></div>}
            {counts?.[item.id]!==undefined && <p><Link className="underline" href={registrations+"/"+item.id+"/sync"} prefetch={false}>{counts[item.id]} imported</Link></p>}
            {forms?.[item.id] && <p><Link className="underline" href={registrations+"/"+item.id+"/form"} prefetch={false}>{forms[item.id]}</Link></p>}</div>
          <Menu access={tools[item.id]} records={records.includes(item.id)} count={counts?.[item.id]} form={forms?.[item.id]} policy={policies?.includes(item.id) ?? false} item={item} busy={busy} act={act}/>
        </article>)}
      {pages>1 && <nav className="ops-bar" aria-label="Registration pages">
        <button disabled={current===1} onClick={()=>setPage(current-1)}>Previous</button>
        Page {current} of {pages}
        <button disabled={current===pages} onClick={()=>setPage(current+1)}>Next</button>
      </nav>}
    </section>
  </>;
}
