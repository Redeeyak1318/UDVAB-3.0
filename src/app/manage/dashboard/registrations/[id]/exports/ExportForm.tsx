"use client";
import Link from "next/link";
import {useState,useTransition} from "react";
import {registrations} from "@/components/dashboard/navigation";
import {human} from "@/lib/registration-records";
import {allowed,columns,modes,filters,type Mode,type Preview} from "@/lib/registration-exports";

function preset(mode:Mode){
  const base=["reference","event","type","team","leader","size","submitted","approval","allocation","withdrawal"];
  if(mode==="payments") return [...base,"amount","payment"];
  if(mode==="waiting") return [...base,"queued"];
  if(mode==="members"||mode==="roster") return [...base,"participant","role","membership","verification"];
  return base;
}
const names:Record<string,string>=columns;
const messages:Record<string,string>={limited:"More than 2,000 rows or 4 MB of projected data. Narrow the filters or select fewer columns.",
  denied:"Export access denied.",changed:"The data changed. Review the export again.",error:"Unable to export. Check access and try again."};
export function ExportForm({id,title,finance}:{id:string;title:string;finance:boolean}){
  const [mode,setMode]=useState<Mode>("summary");
  const [selected,set]=useState(preset("summary"));
  const [criteria,filter]=useState<Record<string,string>>({});
  const [preview,review]=useState<Preview|null>(null);
  const [message,report]=useState("");
  const [busy,start]=useTransition();
  const path=registrations+"/"+id;
  const options={mode,columns:selected,filters:criteria};
  function request(){
    start(async()=>{
      report("");
      try{
        const response=await fetch(path+"/exports/download",{method:"POST",cache:"no-store",redirect:"error",
          headers:{"Content-Type":"application/json","X-UDVAB-Export":"1"},body:JSON.stringify({options,token:preview?.token??null})});
        if(!response.ok){
          const result=await response.json();
          review(null);report(messages[result.error]??messages.error);return;
        }
        if(!preview){review(await response.json());return;}
        if(!response.headers.get("content-type")?.startsWith("text/csv")) throw Error();
        const url=URL.createObjectURL(await response.blob());
        const link=document.createElement("a");link.href=url;link.download="udvab-"+mode+"-"+id+".csv";
        link.click();window.setTimeout(()=>URL.revokeObjectURL(url),30000);
        review(null);report("CSV generated. Keep this download private.");
      }catch{review(null);report(messages.error);}
    });
  }
  return <div className="records reg-tools">
    <header className="ops-bar"><h1>Registration exports</h1><Link href={path+"/records"} prefetch={false}>Records</Link></header>
    <h2>{title}</h2>
    <p className="ops-help">Private CSV · Up to 2,000 rows and 4 MB of projected data. Contact fields are reported values. Payment references are excluded.</p>
    <fieldset disabled={busy||!!preview} className="desk-panel">
      <div className="record-grid">
        <label>Export type<select value={mode} onChange={e=>{
          const value=Object.keys(modes).find((key):key is Mode=>key===e.target.value);
          if(value){setMode(value);set(preset(value));filter({});report("");}
        }}>{Object.entries(modes).filter(([k])=>finance||k!=="payments").map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        {Object.entries(filters).filter(([k])=>finance||k!=="payment").map(([k,values])=><label key={k}>{k==="pending"?"Pending corrections":human(k)}
          <select value={criteria[k]??""} onChange={e=>{
            const next={...criteria};if(e.target.value) next[k]=e.target.value;else delete next[k];filter(next);
          }}><option value="">All</option>{values.map(v=><option key={v} value={v}>{human(v)}</option>)}</select></label>)}
      </div>
      <h2>Columns</h2>
      <div className="record-grid">{allowed(mode,finance).map(k=><label className="ops-check" key={k}>
        <input type="checkbox" checked={selected.includes(k)} onChange={e=>set(e.target.checked?[...selected,k]:selected.filter(x=>x!==k))}/>{names[k]}</label>)}</div>
      <div className="ops-bar"><button onClick={()=>{set(preset(mode));filter({});report("");}}>Reset</button>
        <button className="button" disabled={!selected.length} onClick={request}>Review export</button></div>
    </fieldset>
    <div role="status">{busy?"Preparing export…":message|| (preview?preview.count+" rows ready for review.":"")}</div>
    {preview&&<section className="desk-panel" aria-label="Confirm export">
      <h2>{modes[mode]} · {preview.registrations} registrations · {preview.count} rows</h2>
      <p>{Object.entries(criteria).map(([k,v])=>human(k)+" · "+human(v)).join(" / ")||"No additional filters"}</p>
      <p>{selected.map(k=>names[k]).join(" · ")}</p>
      <div className="ops-bar"><button disabled={busy} onClick={()=>review(null)}>Cancel</button>
        <button className="button" disabled={busy||!preview.count} onClick={request}>Confirm and download CSV</button></div>
    </section>}
  </div>;
}
