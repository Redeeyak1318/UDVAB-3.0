"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {DigitalPass} from "@/components/dashboard/DigitalPass";
import {available,fields,percent,preview,type Access,type Person,type Summary,type Visit} from "@/lib/attendance";
import {displayTime} from "@/lib/events/management";
import {send,path,feedback,failure} from "./client";

const empty={search:"",status:"",eligible:"",group:"",sort:"",page:1};
const actions={manual:"Check in",exception:"Exception check-in",issue:"Issue / rotate pass",revoke:"Revoke pass",reverse:"Reverse check-in"};
type Action=keyof typeof actions;
type Pass={code:string;person:Person;expires?:string};
export function Desk({id,access}:{id:string;access:Access}){
 const [query,setQuery]=useState(empty);
 const [data,setData]=useState<Summary>();
 const [history,setHistory]=useState<{page:number;rows:Visit[]}>();
 const [pass,setPass]=useState<Pass>();
 const dialog=useRef<HTMLDialogElement>(null);
 const [busy,setBusy]=useState(true);
 const [message,setMessage]=useState("");
 const [columns,setColumns]=useState(Object.keys(fields));
 useEffect(()=>{
   let active=true;
   send<Summary>(id,{...empty,op:"list"}).then(r=>{
     if(!active)return;
     if(r.status)setMessage(feedback(r));else setData(r);
   }).catch(e=>{if(active)setMessage(failure(e));}).finally(()=>{if(active)setBusy(false);});
   function hide(){if(document.hidden){dialog.current?.close();setPass(undefined);}}
   document.addEventListener("visibilitychange",hide);
   return ()=>{active=false;document.removeEventListener("visibilitychange",hide);};
 },[id]);
 async function run(task:()=>Promise<void>){
   setBusy(true);setMessage("");
   try{await task();}catch(e){setMessage(failure(e));}finally{setBusy(false);}
 }
 async function load(next:typeof empty){
   const r=await send<Summary>(id,{...next,op:"list"});
   if(r.status){setMessage(feedback(r));setHistory(undefined);setData(undefined);return;}
   setData(r);setQuery(next);setHistory(undefined);
 }
 function show(value:Pass){
   if(document.hidden)return;
   setPass(value);dialog.current?.showModal();
 }
 async function act(op:Action,p:Person,form:FormData){
   if(!window.confirm(actions[op]+" — "+p.participant+"?"+(op==="issue"?" Any previous code will stop working.":"")))return;
   await run(async()=>{
     const r=await send<{credential?:string}>(id,{op,person:p.person,revision:p.revision,occupant:p.occupant,
       visit:p.visit,pass:p.pass,request:crypto.randomUUID(),reason:form.get("reason"),confirmed:true,inspected:form.has("inspected")});
     setMessage(feedback(r));
     if(r.status==="issued"&&r.credential)show({code:r.credential,expires:r.time,person:p});
     if(r.status==="denied"){setData(undefined);setHistory(undefined);return;}
     await load(query);
   });
 }
 function visits(page:number){
   void run(async()=>{
     const r=await send<{rows:Visit[]}>(id,{op:"history",page});
     if(r.status)setMessage(feedback(r));else setHistory({page,rows:r.rows});
   });
 }
 async function download(){
   const body={op:"export",columns};
   const r=await send<{snapshot:string;count:number}>(id,body);
   if(r.status){setMessage(feedback(r));return;}
   if(window.confirm("Download "+r.count+" participants for the whole event? Keep this file private.")){
     const file=await send(id,{...body,snapshot:r.snapshot});
     setMessage(feedback(file));
   }
 }
 return <section className="records">
  <header className="ops-bar"><h1>Attendance</h1><Link className="bg-black p-4 text-white" prefetch={false} href={path(id)+"/scan"}>Scan QR pass →</Link>
   <button disabled={busy} onClick={()=>run(()=>load(query))}>Refresh</button></header>
  <p className="record-feedback" role="status">{busy?"Working…":message}</p>
  {data&&<>
   <h2>{data.event}</h2>
   <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">{Object.entries({"Reported people":data.total,Registrations:data.entries,Eligible:data.eligible,
    "Checked in":data.checked,"Eligible remaining":data.remaining,"Attendance / reported":percent(data.checked,data.total),
    "Needs review":data.attention,"Last check-in":data.last?displayTime(data.last):"—"}).map(([k,v])=>
    <div className="desk-panel" key={k}><span className="technical">{k}</span><p className="font-bold">{v}</p></div>)}</div>
   <div className="ops-bar"><button disabled={busy} onClick={()=>show({code:preview,person:{person:"",revision:"",occupant:"",participant:"Sample participant",
     team:"Demo team",role:"leader",eligibility:"Preview",arrival:null,visit:null}})}>Preview sample pass</button>
    {access.directory&&<button disabled={busy} onClick={()=>history?setHistory(undefined):visits(1)}>{history?"Close history":"Attendance history"}</button>}</div>
   {history&&<section className="desk-panel"><h2>History · IST</h2>
    {!history.rows.length&&<p>No further visits.</p>}
    {history.rows.map((v,i)=><p key={i} className="border-b py-2">{v.participant} · {v.reference} · {v.role} {v.former&&"· Former occupant — review"} · {displayTime(v.arrived)} · {v.method} {v.reason}
     {v.reversed&&" · Reversed "+displayTime(v.reversed)+" · "+v.correction}</p>)}
    <button disabled={busy||history.page===1} onClick={()=>visits(history.page-1)}>Previous visits</button>
    <button disabled={busy||history.rows.length<25} onClick={()=>visits(history.page+1)}>Next visits</button></section>}
   {access.download&&<details className="desk-panel"><summary>Export attendance CSV · Entire event</summary>
    <fieldset disabled={busy} className="record-grid">{Object.entries(fields).map(([key,label])=><label className="ops-check" key={key}>
     <input type="checkbox" checked={columns.includes(key)} onChange={e=>setColumns(e.target.checked?[...columns,key]:columns.filter(k=>k!==key))}/>{label}</label>)}</fieldset>
    <button disabled={busy||!columns.length} onClick={()=>run(download)}>Review export</button></details>}
   <form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);const get=(k:string)=>String(f.get(k)??"");
     void run(()=>load({search:get("search"),status:get("status"),eligible:get("eligible"),group:get("group"),sort:get("sort"),page:1}));}}>
    <fieldset disabled={busy} className="record-grid">
     <label>Participant or team{access.directory?" / reference":" (2+ characters)"}<input name="search" type="search" maxLength={100} required={!access.directory} minLength={access.directory?1:2}/></label>
     <label>Attendance<select name="status"><option value="">Everyone</option><option value="present">Checked in</option><option value="absent">Absent</option></select></label>
     <label>Eligibility<select name="eligible"><option value="">All</option><option value="yes">Eligible</option><option value="no">Requires attention</option></select></label>
     <label>Format<select name="group"><option value="">All</option><option value="team">Teams</option><option value="solo">Individuals</option></select></label>
     <label>Sort<select name="sort"><option value="">Participant</option><option value="team">Team</option></select></label>
     <button>Search and filter</button>
    </fieldset>
   </form>
   <p role="status">{!access.directory&&!query.search?"Search by name for manual check-in.":data.matches+" participants found"}</p>
   {data.rows.map(p=><article className="desk-panel" key={p.occupant}>
    <h3>{p.participant} · {p.role}</h3>
    <p>{p.team} {p.size!==undefined&&p.role!=="individual"&&" · Team present "+p.here+"/"+p.size}</p>
    {p.reference&&<Link className="technical underline" href={path(id).replace(/attendance$/,"records/")+p.reference} prefetch={false}>{p.reference}</Link>}
    <p><strong>{p.arrival?"Checked in · "+displayTime(p.arrival)+" "+(p.method??""):"Absent"}</strong> · {p.eligibility}
     {p.visit&&p.eligibility!=="Eligible"&&" · Review attendance"}{p.reversed&&" · Prior reversal"}</p>
    {access.owner&&p.pass&&<p>{p.expired?"Expired":"Pass valid until"} · {displayTime(p.expires)}</p>}
    <div className="ops-bar">{(Object.keys(actions) as Action[]).map(op=>{
      if(!available(access,op,p))return null;
      return <form key={op} onSubmit={e=>{e.preventDefault();void act(op,p,new FormData(e.currentTarget));}}>
       <fieldset disabled={busy}>
        {op==="exception"&&<><label>Identity exception reason<select required name="reason" defaultValue=""><option value="">Choose reason</option>
         <option value="physical_id">Unlinked · physical ID inspected</option><option value="institution_id">Unlinked · institution ID inspected</option></select></label>
         <label className="ops-check"><input required type="checkbox" name="inspected"/>I inspected physical ID. This exception does not verify ownership.</label></>}
        {op==="reverse"&&<label>Correction reason<select required name="reason" defaultValue=""><option value="">Choose reason</option>
         <option value="wrong_person">Wrong participant</option><option value="accidental">Accidental check-in</option><option value="duplicate_entry">Duplicate entry</option></select></label>}
        <button>{actions[op]}</button>
       </fieldset>
      </form>;
    })}</div>
   </article>)}
   <div className="ops-bar"><button disabled={busy||query.page===1} onClick={()=>run(()=>load({...query,page:query.page-1}))}>Previous</button>
    Page {query.page}<button disabled={busy||query.page*25>=data.matches} onClick={()=>run(()=>load({...query,page:query.page+1}))}>Next</button></div>
   <dialog ref={dialog} className="m-auto w-full max-w-sm p-3 backdrop:bg-black/70" aria-label="Digital pass" onClose={()=>setPass(undefined)}>
    {pass&&<DigitalPass event={data.event} start={data.start} venue={data.venue} participant={pass.person.participant} team={pass.person.team}
      reference={pass.person.reference} code={pass.code} expires={pass.expires}/>}
    <button onClick={()=>dialog.current?.close()}>Close pass</button>
   </dialog>
  </>}
 </section>;
}
