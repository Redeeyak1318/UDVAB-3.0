"use client";
import Link from "next/link";
import {useEffect,useRef,useState,useTransition} from "react";
import {registrations} from "@/components/dashboard/navigation";
import {displayTime} from "@/lib/events/management";
import {period,reviewDate,reasons,type Workspace,type Command,type Review,type Reason} from "@/lib/registration-retention";
import {manageRetention} from "./actions";

const options=[30,90,180,365];
function preset(n:number|null){return n===null?"manual":options.includes(n)?String(n):"custom";}

export function Privacy({id,initial}:{id:string;initial:Workspace}){
 const [data,setData]=useState(initial);
 const [mode,setMode]=useState(preset(initial.days));
 const [review,setReview]=useState<Review>();
 const [reason,setReason]=useState<Reason>("retention");
 const [message,setMessage]=useState("");
 const [busy,start]=useTransition();
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
   if(review&&!dialog.current?.open)dialog.current?.showModal();
 },[review]);
 function close(){dialog.current?.close();setReview(undefined);}
 function submit(command:Command){
   setMessage("");
   start(async()=>{
    try{
     const result=await manageRetention(id,command);
     if("error" in result){close();setMessage(result.error);return;}
     if("review" in result){
       setReview(result.review);return;
     }
     close();
     const fresh="workspace" in result?result:await manageRetention(id,{op:"view",page:1});
     if(!("workspace" in fresh)){setMessage("Refresh to check the recorded result before continuing.");return;}
     setData(fresh.workspace);setMode(preset(fresh.workspace.days));
     if("count" in result)setMessage(result.count?
       result.count+" registrations anonymized. "+(fresh.workspace.eligible?"Review another batch to continue.":"No eligible registrations remain."):"Retention policy saved. No records were erased.");
    }catch{close();setMessage("Connection interrupted. Refresh and check operation history before retrying.");}
   });
 }
 const view=(page:number)=>submit({op:"view",page});
 const preview=(subject:string|null)=>submit({op:"preview",subject,scope:subject?"single":"batch",reason});
 return <section className="records">
  <header className="ops-bar"><h1>Registration privacy</h1>
   <Link prefetch={false} href={registrations+"/"+id+"/records"}>Participant records</Link>
   <button disabled={busy} onClick={()=>view(1)}>Refresh</button></header>
  <h2>{data.title}</h2>
  <p role="status" className="record-feedback">{busy?"Checking registration data…":message}</p>
  <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
   {Object.entries({"Current registrations":data.total,"Due for review":data.eligible,Blocked:data.blocked,
     "Anonymized to date":data.totals.entries}).map(([label,value])=>
      <div className="desk-panel" key={label}><span className="technical">{label}</span><p className="text-xl font-bold">{value}</p></div>)}
  </div>
  <form className="desk-panel" onSubmit={e=>{
    e.preventDefault();
    const days=mode==="manual"?null:Number(mode==="custom"?new FormData(e.currentTarget).get("days"):mode);
    submit({op:"policy",revision:data.revision,days});
  }}>
   <h2>Review policy · {period(data.days)}</h2>
   <p>Manual review starts after the event ends. A period delays eligibility. Nothing runs automatically.</p>
   <fieldset disabled={busy} className="record-grid">
    <label>Review after<select value={mode} onChange={e=>setMode(e.target.value)}>
     <option value="manual">Manual review only</option>{options.map(n=><option key={n} value={n}>{n} days</option>)}
     <option value="custom">Custom period</option></select></label>
    {mode==="custom"&&<label>Days (1–3650)<input key={data.revision} type="number" required min={1} max={3650} name="days" defaultValue={data.days??""}/></label>}
    <button>Save policy</button>
   </fieldset>
   {data.end&&mode!=="custom"&&mode!==preset(data.days)&&<p>Proposed review date · {displayTime(reviewDate(data.end,mode==="manual"?null:Number(mode)))}</p>}
   {data.due&&<p>Review from {displayTime(data.due)}</p>}
   {data.gate&&<p className="font-bold">{data.gate}</p>}
  </form>
  <section className="desk-panel">
   <h2>Review registrations</h2>
   <p>Use the reference from Participant records. Each selection includes the entire team. Batches take up to 25 eligible registrations across all pages.</p>
   <fieldset disabled={busy}>
    <label>Reason<select value={reason} onChange={e=>{const item=Object.keys(reasons).find(k=>k===e.target.value);
      if(item==="retention"||item==="request"||item==="minimization")setReason(item);}}>
     {Object.entries(reasons).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
    <button disabled={!data.eligible||reason==="request"} onClick={()=>preview(null)}>Preview next batch</button>
    {!data.rows.length&&<p>No registrations on this page.</p>}
    {data.rows.map(r=><div className="record-row" key={r.id}>
     <Link className="technical break-all" prefetch={false} href={registrations+"/"+id+"/records/"+r.id}>{r.id}</Link>
     <span>{r.people} reported · {r.blocker||"Eligible"}</span>
     {!r.blocker&&<button onClick={()=>preview(r.id)}>Preview registration</button>}
    </div>)}
    <div className="ops-bar"><button disabled={data.page===1} onClick={()=>view(data.page-1)}>Previous</button>
     Page {data.page}<button disabled={data.page*25>=data.total} onClick={()=>view(data.page+1)}>Next</button></div>
   </fieldset>
  </section>
  <section className="desk-panel"><h2>Recent privacy operations</h2>
   <p>Retained totals · {data.totals.people} people · {data.totals.approved} approved · {data.totals.verified} verified payments · {data.totals.allocated} allocated participants · {data.totals.admitted} attended</p>
   {!data.history.length&&<p>No operations recorded.</p>}
   {data.history.map((h,i)=><p className="border-t py-2" key={i}>{displayTime(h.occurred)} · {h.scope} · {h.reason} · {period(h.days)} · {h.entries} registrations · {h.people} people</p>)}
  </section>
  <dialog ref={dialog} className="m-auto max-h-[90dvh] w-[min(94vw,34rem)] overflow-y-auto border-t-4 border-[#ff5000] bg-[#faf9f6] p-5 backdrop:bg-black/70"
    aria-labelledby="review-heading" onCancel={e=>{if(busy)e.preventDefault();}} onClose={()=>setReview(undefined)}>
   {review&&<form key={review.token} onSubmit={e=>{
      e.preventDefault();const f=new FormData(e.currentTarget);
      submit({op:"confirm",subject:review.subject,scope:review.scope,reason:review.reason,token:review.token,ack:f.has("ack"),typed:String(f.get("typed"))});
   }}>
    <h2 id="review-heading">Irreversible anonymization · {review.title}</h2>
    <p>{review.subject||"Event batch"} · {reasons[review.reason]}</p>
    <p>{review.entries} registrations · {review.people} people · {review.blocked} blocked · {review.remaining-review.entries} eligible after this batch</p>
    <p>{review.passes} pass records removed · {review.queued} outstanding notices suppressed. Individual attendance and answers will be erased.</p>
    <p>Retained totals include {review.approved} approved, {review.verified} verified payments, {review.allocated} allocated people and {review.admitted} attendees. Restricted suppression keys and audit metadata remain.</p>
    <p className="my-3 border-l-4 border-[#ff5000] pl-3 font-bold">This cannot be undone. Google Forms responses, backups, delivered messages and downloaded exports remain outside this operation.</p>
    <p>Preview expires {displayTime(review.expires)}. Sign-in must be less than 10 minutes old.</p>
    <fieldset disabled={busy}>
     <label className="ops-check"><input type="checkbox" name="ack" required/>I reviewed the scope and authorize permanent erasure.</label>
     <label>Type ANONYMIZE<input name="typed" autoComplete="off" required pattern="ANONYMIZE"/></label>
     <div className="ops-bar"><button type="button" onClick={close}>Cancel</button>
      <button className="font-bold" type="submit">{busy?"Processing…":"Permanently anonymize"}</button></div>
    </fieldset>
   </form>}
  </dialog>
 </section>;
}
