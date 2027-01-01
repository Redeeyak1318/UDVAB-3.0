"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { IndustrialStripes, Select, TextInput } from "@/components/ui";
import { RowActions } from "@/components/dashboard/RowActions";
import { PublicationRefresh } from "@/components/dashboard/PublicationRefresh";
import type { ManagedUpdates } from "@/services/managed-updates";
import { categories } from "@/types/announcement";
import { displayTime, publicationLabels } from "@/lib/events/management";
import { updatesRoot as root, privateImage } from "@/lib/updates";
import { Poster } from "../events/Poster";
import { saveUpdate } from "./actions";

const defaults={q:"",category:"",status:"",sort:"Recent",pinned:false,urgent:false,automatic:false};
type Item=ManagedUpdates["items"][number];
export function Directory({items,next,now,automatic}:Pick<ManagedUpdates,"items"|"next"|"now">&{automatic:boolean}) {
  const router=useRouter();
  const [filters,set]=useState({...defaults,automatic});
  const [page,go]=useState(1);
  const [message,report]=useState("");
  const [busy,start]=useTransition();
  const lock=useRef(false);
  function change(patch:Partial<typeof defaults>) { set({...filters,...patch}); go(1); }
  function act(item:Item,action:string,label:string) {
    if (busy || lock.current || !window.confirm(label+" — "+item.title+"?")) return;
    lock.current=true;
    start(async()=>{
      try {
        const result=await saveUpdate(item.id,item.updated_at,action);
        report(result.message);
        if (result.saved) router.refresh();
      } catch {report("Change not confirmed. Refresh before retrying.");}
      finally {lock.current=false;}
    });
  }
  const rows=items.filter(i=>
    (!filters.category || filters.category===i.category) && (!filters.status || filters.status===i.status) &&
    (!filters.automatic || i.automatic) && (!filters.pinned || i.is_pinned) && (!filters.urgent || i.is_urgent || i.category==="urgent") &&
    [i.title,i.excerpt,i.event?.title,i.activity?.title].join(" ").toLowerCase().includes(filters.q.trim().toLowerCase())
  ).sort((a,b)=>filters.sort==="Title" ? a.title.localeCompare(b.title,"en") :
    (filters.sort==="Oldest"?1:-1)*(Date.parse(a.updated_at)-Date.parse(b.updated_at)));
  const pages=Math.max(1,Math.ceil(rows.length/10)), current=Math.min(page,pages);
  return <>
    <PublicationRefresh at={next} serverNow={now} />
    <header className="ops-bar"><h1>Updates <IndustrialStripes /></h1>
      <button disabled={busy} onClick={()=>start(()=>router.refresh())}>Refresh</button>
      <Link className="button" href={root+"/new"}>New update</Link></header>
    <dl className="ops-counts">{["","draft","scheduled","published","archived","expired"].map(key=>
      <div key={key}><dt>{key==="draft"?"Drafts":key?key[0].toUpperCase()+key.slice(1):"Total updates"}</dt>
        <dd>{items.filter(i=>!key || i.status===key).length}</dd></div>)}</dl>
    <p className="ops-help">Publication counts follow release and expiry in IST. A hidden event or activity also hides its updates.</p>
    <section className="desk-panel" aria-label="Updates directory" aria-busy={busy}>
      <div className="ops-filters">
        <TextInput label="Search updates" type="search" value={filters.q} onChange={e=>change({q:e.target.value})}/>
        <Select label="Category" value={filters.category} onChange={e=>change({category:e.target.value})}>
          <option value="">All categories</option>{Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select>
        <Select label="Publication" value={filters.status} onChange={e=>change({status:e.target.value})}>
          <option value="">All states</option>{Object.entries(publicationLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}</Select>
        <Select label="Sort" value={filters.sort} onChange={e=>change({sort:e.target.value})}>
          <option>Recent</option><option>Oldest</option><option>Title</option></Select>
        <button onClick={()=>change(defaults)}>Clear filters</button>
      </div>
      <div className="ops-bar">{(["automatic","pinned","urgent"] as const).map(key=>
        <label key={key} className="ops-check"><input type="checkbox" checked={filters[key]} onChange={e=>change({[key]:e.target.checked})}/>
          {key==="automatic"?"Automatic drafts ("+items.filter(i=>i.automatic).length+")":key==="urgent"?"Urgent":"Pinned"}</label>)}</div>
      <p role="status">{message} {rows.length} updates</p>
      {!rows.length && <p className="ops-note">{items.length?"No matching updates. Try clearing filters.":"Create the first festival update."}</p>}
      {rows.slice((current-1)*10,current*10).map(i=>{
        const path=root+"/"+i.id;
        return <article key={i.id} className="ops-row">
          {i.image_path ? <Poster src={privateImage(i)} alt={i.image_alt ?? ""}/> : <div className="ops-poster"><span className="technical">No image</span></div>}
          <div><p className="technical">{categories[i.category]} {i.is_pinned && "· Pinned"} {i.is_urgent && "· Urgent"}</p>
            <h2><Link href={path+"/preview"}>{i.title}</Link></h2><small>Updated {displayTime(i.updated_at)}</small></div>
          <div>{i.event?.title} {i.activity?.title}
            {i.automatic && <p className="technical">Automatic draft</p>}
            {i.stale && <strong>Schedule changed again · review before publishing</strong>}</div>
          <div><span className="desk-tag technical">{publicationLabels[i.status]}</span>
            <p>{i.blocked?"Linked item hidden":i.status==="published"?"Visible":"Private"}</p></div>
          <UpdateActions item={i} path={path} busy={busy} onAction={act} />
        </article>;
      })}
      {pages>1 && <nav className="ops-bar" aria-label="Updates pagination">
        <button disabled={current===1} onClick={()=>go(current-1)}>Previous</button>
        Page {current} of {pages}<button disabled={current===pages} onClick={()=>go(current+1)}>Next</button></nav>}
    </section>
  </>;
}

function UpdateActions({item,path,busy,onAction}: {
  item: Item;
  path: string;
  busy: boolean;
  onAction: (item: Item, action: string, label: string) => void;
}) {
  function action(key:string,label:string) {
    return <button disabled={busy} onClick={()=>onAction(item,key,label)}>{label}</button>;
  }
  return <RowActions title={item.title}>
    <Link href={path+"/preview"}>Private preview</Link><Link href={path+"/edit"}>Edit</Link>
    {action("duplicate","Duplicate as draft")}
    {action("pin",item.is_pinned?"Unpin":"Pin")}{action("urgent",item.is_urgent?"Remove urgency":"Mark urgent")}
    {item.status==="archived" ? action("draft","Restore as draft") : <>
      <Link href={path+"/edit#publishing"}>Publish or schedule</Link>
      {item.status!=="draft" && action("draft","Unpublish")}
      {action("archive",item.automatic?"Dismiss and archive":"Archive")}
    </>}
  </RowActions>;
}
