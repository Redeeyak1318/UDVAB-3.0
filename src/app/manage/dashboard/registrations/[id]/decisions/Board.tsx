"use client";
import {ToolLinks} from "@/components/dashboard/ToolLinks";
import type {Tools} from "@/services/registration-tools";


import Link from "next/link";
import {useRef,useState,useTransition} from "react";
import {registrations} from "@/components/dashboard/navigation";
import {displayTime} from "@/lib/events/management";
import {human} from "@/lib/registration-records";
import {defaults,actions,validReasons,available,reasons,money,fits,type Workspace,type Row,type Operation,type Filters} from "@/lib/registration-decisions";
import {apply,fetchPage} from "./actions";
import {Unavailable} from "../records/Unavailable";

const filters=[
  ["approval","Approval",["pending","approved","rejected"]],
  ["payment","Payment",["not_required","pending","verified","rejected"]],
  ["allocation","Capacity",["pending","allocated","waitlisted","released"]],
  ["withdrawal","Withdrawal",["none","requested","withdrawn","declined"]],
  ["blocked","Blocking issues",["true","false"]],["review","Needs attention",["true","false"]],
  ["sort","Order",["oldest","updated","queue"]]
] as const;
const errors={conflict:"Records or policy changed. Refresh and review before acting again.",
  denied:"Access denied.",invalid:"This action is unavailable. Check the policy, queue, evidence and current record.",
  error:"Result uncertain. Refresh to check current records before trying again."};
type Selection={op:Operation;r?:Row;version:string};

export function Board({id,initial,access}:{access?:Tools;id:string;initial:Workspace}){
  const [w,show]=useState(initial);
  const [draft,edit]=useState(defaults);
  const [query,select]=useState(defaults);
  const [selection,choose]=useState<Selection|null>(null);
  const [busy,start]=useTransition();
  const [notice,report]=useState("");
  const [failed,fail]=useState(false);
  const [denied,deny]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  const path=registrations+"/"+id+"/records";
  async function load(next:Filters,message=""):Promise<void>{
    try {
      const result=await fetchPage(id,next);
      if(typeof result==="string"){deny(result==="denied");fail(true);report("Could not load decisions. Refresh to retry.");return;}
      if(!result.rows.length&&next.page>1) return await load({...next,page:1},message);
      show(result);select(next);edit(next);fail(false);report(message);
    } catch {fail(true);report("Could not refresh. Check access and retry.");}
  }
  function refresh(next:Filters){start(async()=>{await load(next);});}
  function open(op:Operation,r?:Row){
    choose({op,r,version:w.version});
  }
  function save(form:FormData){
    if(!selection||failed||busy) return;
    const {r,op,version}=selection;
    dialog.current?.close();choose(null);
    start(async()=>{
      try{
        const result=await apply(id,query,{operation:op,subject:r?.id??null,expected:r?.revision??null,version,
          reason:String(form.get("reason")??""),ack:form.has("ack"),evidence:form.has("evidence"),conflict:form.has("conflict")});
        if(typeof result==="string"){deny(result==="denied");fail(true);report(errors[result]);return;}
        await load(query,(result.changed?"Decision recorded.":"No eligible change.")+(result.automatic?" Policy approved the registration.":"")+
          (result.moved?" Promoted "+result.moved+" entries.":"")+(result.moved===20?" Check the queue for another batch.":""));
      }catch{fail(true);report(errors.error);}
    });
  }
  if(denied) return <Unavailable status="denied"/>;
  const queueReason=selection&&["promote","allocate","continue_queue"].includes(selection.op);
  const payment=selection&&["verify","deny_payment"].includes(selection.op);
  return <div className="records decisions">
    <header className="ops-bar"><h1>Registration decisions</h1><ToolLinks id={id} access={access}/><Link prefetch={false} href={path}>Records</Link>
      <button disabled={busy} onClick={()=>refresh(query)}>Refresh</button></header>
    <section className="desk-panel">
      <h2>{w.title}</h2>
      <p>Approval · {human(w.policy??"missing_policy")} / Payment · {w.method==="upi"?"UPI":human(w.method??"pending")} · {money(w.fee)} {w.basis&&"per "+w.basis}</p>
      <p>Capacity · {w.unit?human(w.unit):"Unconfigured"} · {w.used} used / {w.unit?w.capacity??"Unlimited":"—"} {w.remaining!==null&&" · "+w.remaining+" remaining"}</p>
      {w.capacity!==null&&w.used>w.capacity&&<strong role="alert">Over capacity by {w.used-w.capacity}. Existing places retained.</strong>}
      <div className="ops-bar"><p>Queue · {w.promotion?human(w.promotion)+" promotion":"Disabled for new entries"}</p>
        {w.decide&&w.promotion==="automatic"&&w.head&&<button disabled={busy||failed} onClick={()=>open("continue_queue")}>Process queue</button>}</div>
      <p className="ops-help">Identity warnings remain after acknowledgement. New provider edits require review and do not release reserved places.</p>
    </section>
    <dl className="ops-counts">{Object.entries(w.counts).map(([k,value])=><div key={k}><dt>{human(k)}</dt><dd>{value}</dd></div>)}</dl>
    <form className="desk-panel" onSubmit={e=>{e.preventDefault();refresh({...draft,page:1});}}>
      <fieldset className="record-grid" disabled={busy}>
        <label>Reference, name, team, email or phone<input type="search" autoComplete="off" maxLength={100} value={draft.search} onChange={e=>edit({...draft,search:e.target.value})}/></label>
        {filters.map(([k,title,values])=><label key={k}>{title}
          <select value={draft[k]} onChange={e=>edit({...draft,[k]:e.target.value})}>
            <option value="">{k==="sort"?"Newest":"All"}</option>
            {values.map(x=><option key={x} value={x}>{x==="true"?"Yes":x==="false"?"No":human(x)}</option>)}
          </select></label>)}
        <div className="ops-bar"><button className="button">Apply</button><button type="button" onClick={()=>refresh(defaults)}>Clear filters</button></div>
      </fieldset>
    </form>
    <div role="status" className="record-feedback">{busy?"Updating…":notice}
      {failed&&<button disabled={busy} onClick={()=>refresh(query)}>Refresh</button>}</div>
    <p>{w.count} matching submissions</p>
    {!w.rows.length&&<p>{w.counts.submissions?"Clear filters or try another search.":"No available submissions."}</p>}
    {w.rows.map(r=><article key={r.id} className="desk-panel">
      <div className="ops-bar"><Link prefetch={false} href={path+"/"+r.id}>{r.label||"Name missing"} →</Link>
        <span>{human(r.kind)} · {displayTime(r.submitted)}</span></div>
      <p className="technical">{r.id}</p>
      <div className="decision-tags">{Object.entries({Approval:r.approval,Payment:r.pay,Allocation:r.allocation,Withdrawal:r.withdrawal}).map(([name,value])=>
        <span key={name}>{name} · <strong>{human(value)}</strong></span>)}</div>
      <p>Requested · {r.units} {w.unit} / Expected · {money(r.amount)}
        {r.position!==null&&" / Queue #"+r.position+" · "+displayTime(r.queued)}</p>
      {!r.identity&&<p>Identity unverified{r.ack&&" · acknowledged by organizer"}</p>}
      {r.importReview&&<p>Review submission timing and original import warnings before manual approval.</p>}
      {!!r.blocks.length&&<p className="ops-note">Blocked · {r.blocks.map(human).join(" · ")}</p>}
      {r.allocation!=="allocated"&&r.ready&&<p>{w.head&&w.head!==r.id?"Earlier eligible entry has priority.":!fits(w.remaining,r.units)?"Insufficient space for the full entry. Queue order is preserved.":"Eligible for a place."}</p>}
      {w.finance&&w.method!=="free"&&<>
        <p>Reported reference · {r.reference||"None supplied"} · Unverified evidence</p>
        {r.reuse&&<p className="ops-note">Reference reused within this event. Reconcile independently.</p>}
        {r.paymentReview&&<p>{human(r.paymentReview.action)} · {displayTime(r.paymentReview.at)} · {r.paymentReview.by} · {human(r.paymentReview.reason)}</p>}
      </>}
      <div className="ops-bar">{available(w,r).map(op=><button disabled={busy||failed} key={op} onClick={()=>open(op,r)}>{actions[op][0]}</button>)}</div>
    </article>)}
    <nav className="ops-bar" aria-label="Decision pages"><button disabled={busy||query.page===1} onClick={()=>refresh({...query,page:query.page-1})}>Previous</button>
      Page {query.page} of {Math.max(1,Math.ceil(w.count/10))}
      <button disabled={busy||query.page*10>=w.count} onClick={()=>refresh({...query,page:query.page+1})}>Next</button></nav>
    {selection&&<dialog aria-labelledby="decision-title" ref={element=>{dialog.current=element;if(element&&!element.open) element.showModal();}}
      onCancel={()=>choose(null)}>
      <form onSubmit={event=>{event.preventDefault();save(new FormData(event.currentTarget));}}>
        <h2 id="decision-title">{actions[selection.op][0]}</h2>
        <p>{selection.r?.label} {selection.r?.id}</p><p>{actions[selection.op][1]}</p>
        {selection.op==="approve"&&!selection.r?.identity&&<label className="ops-check"><input type="checkbox" name="ack" required/>I acknowledge unverified identity. This grants no account ownership.</label>}
        {payment&&<label className="ops-check"><input type="checkbox" name="evidence" required/>I independently checked external payment evidence for {money(selection.r?.amount??null)}.</label>}
        {payment&&selection.r?.reuse&&<label className="ops-check"><input type="checkbox" name="conflict" required/>I reconciled the repeated reference against external records.</label>}
        <label>Reason<select required name="reason" defaultValue={queueReason?"queue_order":""}>
          <option value="">Choose a reason</option>
          {Object.entries(reasons).filter(([k])=>validReasons(selection.op).includes(k))
            .map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
        <div className="ops-bar"><button type="button" onClick={()=>{dialog.current?.close();choose(null);}}>Cancel</button><button className="button" disabled={busy}>Confirm</button></div>
      </form>
    </dialog>}
  </div>;
}
