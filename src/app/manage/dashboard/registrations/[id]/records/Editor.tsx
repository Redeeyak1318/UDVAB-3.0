"use client";
import {ToolLinks} from "@/components/dashboard/ToolLinks";
import type {Tools} from "@/services/registration-tools";


import Link from "next/link";
import {useEffect,useState,useTransition} from "react";
import {registrations} from "@/components/dashboard/navigation";
import {displayTime} from "@/lib/events/management";
import {comparison,pairAllowed,draftOf,differences,human,labels,reasons,teamReview,
  type Detail,type Draft,type Operation,type Pair} from "@/lib/registration-records";
import {saveRecord} from "./actions";
import {Unavailable} from "./Unavailable";

const prompts={
  correct:"Save these corrections? The original import stays available.",
  accept:"Replace all effective answers and pending members with the proposed response? This replaces organizer corrections, including omitted values.",
  reject:"Reject this version of the Google response and keep current corrections?",
  duplicate:"Mark this submission as a duplicate of the selected record? Both records will remain available.",
  distinct:"Record these submissions as distinct?",
  reopen:"Remove the previous decision and reopen this pair for review?"
};
const errors={
  invalid:"Check the event limits, contact details, required answers and duplicate relationships. Reopen an existing link before changing it.",
  conflict:"This record, proposal, related submission or policy has changed. Reload before continuing.",
  error:"Could not confirm the result. Reload to check before retrying.",
  denied:"Access denied"
};
function fieldName(row:Detail,key:string) {
  if (key==="full_name"&&row.kind==="team") return "Leader name";
  return row.labels[key]||human(key);
}

export function Editor({id,initial,access}:{access?:Tools;id:string;initial:Detail}) {
  const [edit,setEdit]=useState<{base:Detail;draft:Draft}|null>(null);
  const [saved,setSaved]=useState<{initial:Detail;data:Detail}|null>(null);
  const latest=saved?.initial===initial?saved.data:initial;
  const row=edit?.base??latest;
  const [reason,setReason]=useState("");
  const [message,report]=useState("");
  const [busy,start]=useTransition();
  const [denied,setDenied]=useState(false);
  const [conflict,block]=useState(false);
  const stale=conflict||row.revision!==latest.revision||row.config!==latest.config;
  const path=registrations+"/"+id+"/records";
  const base=draftOf(row.effective);
  const draft=edit?.draft??base;
  const {dirty,patch}=differences(base,draft);
  const team=row.kind==="team";
  const warning=team?teamReview({...row.effective,fields:{phone:[draft.fields.phone],contact_email:[draft.fields.contact_email]},
    members:draft.members.map((m,i)=>({...m,slot:i+1}))},row.min,row.max):[];
  const canManage=row.manage&&latest.manage;
  useEffect(()=>{
    if (!dirty||denied) return;
    function leave(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=true;}
    function navigate(e:MouseEvent){
      if (e.target instanceof Element&&e.target.closest("a:not([target])")&&!window.confirm("Discard unsaved record changes?")) {
        e.preventDefault();e.stopPropagation();
      }
    }
    window.addEventListener("beforeunload",leave);
    document.addEventListener("click",navigate,true);
    return ()=>{window.removeEventListener("beforeunload",leave);document.removeEventListener("click",navigate,true);};
  },[dirty,denied]);

  function change(next:Draft){setEdit({base:row,draft:next});report("");}
  function discard(){
    if (dirty&&!window.confirm("Discard unsaved corrections?")) return;
    setEdit(null);setReason("");report("Local edits discarded.");
  }
  function submit(operation:Operation,pair?:Pair) {
    if (!reason||busy||stale||!window.confirm(prompts[operation]+" Material changes may reopen decisions, release places and promote queued entries." +(pair?"\n"+pair.peer:""))) return;
    const payload={config:row.config,...(pair?{peer:pair.peer,revision:pair.revision}:operation==="correct"?patch:{key:row.key})};
    start(async()=>{
      try {
        const result=await saveRecord(id,row.id,{expected:row.revision,operation,reason,payload});
        if (typeof result==="string") {
          if (result==="denied") setDenied(true);
          if (result==="conflict") block(true);
          report(errors[result]);return;
        }
        setSaved({initial,data:result});setEdit(null);setReason("");report("Record updated.");
      } catch {report(errors.error);}
    });
  }
  if (denied) return <Unavailable status="denied"/>;
  const reasonInput=<label>Reason for action
    <select required value={reason} onChange={e=>setReason(e.target.value)}>
      <option value="">Select a reason</option>
      {Object.entries(reasons).filter(([key])=>key!=="participant_request"||row.requests).map(([key,text])=><option key={key} value={key}>{text}</option>)}
    </select></label>;
  return <>
    <header className="ops-bar"><h1>Registration details</h1><ToolLinks id={id} access={access}/><Link prefetch={false} href={registrations+"/"+id+"/decisions"}>Decisions</Link><Link href={path} prefetch={false}>All records</Link></header>
    <section className="desk-panel">
      <h2>{row.title}</h2>
      {row.decision&&<p>{Object.entries(row.decision).map(([key,value])=>human(key)+" · "+human(value)).join(" / ")}</p>}
      <p className="technical">{row.id}</p>
      <p>{human(row.kind)} · Google Forms · {row.source||"Imported response"}</p>
      <div className="record-grid ops-help">
        <p>Submitted · {displayTime(row.submitted)}</p><p>Imported · {displayTime(row.received)}</p>
        {row.synced&&<p>Last import activity · {displayTime(row.synced)}</p>}
        <p>Provider edit · {displayTime(row.observed)}</p><p>Record updated · {displayTime(row.updated)}</p>
      </div>
      {team&&<p>{row.effective.members.length+1} reported including leader · Event range {row.min}–{row.max}</p>}
    </section>
    <section className="desk-panel">
      <h2>Review</h2>
      <p>Identity unproven · Imported contacts cannot establish account ownership.</p>
      <p>{row.issues.map(human).join(" · ")||"No completeness issues detected"}</p>
      {row.pairs.some(p=>p.state==="review"||p.changed)&&<p>Contact matches need review</p>}
      {row.proposal&&<p>Google changes pending · Keep pending by leaving them untouched.</p>}
      {row.requested&&<p>Correction requested</p>}
      {!!row.reasons.length&&<p className="ops-help">Import history · {row.reasons.map(human).join(" · ")}</p>}
      {row.locked&&<p>Details locked. Check protected memberships and registration policy.</p>}
      {!canManage&&<p>Read-only access</p>}
    </section>
    <div role="status" className="ops-help record-feedback">{busy?"Saving…":stale?errors.conflict:message}</div>
    {stale&&<button onClick={()=>window.location.reload()}>Reload record</button>}
    <fieldset disabled={busy||stale||!canManage&&!!edit}>
      <div className="ops-bar"><h2>Registration information</h2>
        {canManage&&!row.locked&&!edit&&<button className="button" onClick={()=>change(base)}>Edit record</button>}
      </div>
      {edit&&<form className="desk-panel" autoComplete="off" onSubmit={e=>{e.preventDefault();if(dirty)submit("correct");}}>
        <div className="record-grid">
          {Object.keys(labels).filter(k=>team||k!=="team_name").map(k=><label key={k}>{fieldName(row,k)}
            <input type={k==="contact_email"?"email":k==="phone"?"tel":"text"} maxLength={254} value={draft.fields[k]}
              onChange={e=>change({...draft,fields:{...draft.fields,[k]:e.target.value}})}/></label>)}
        </div>
        {team&&<>
          <h3>Additional members · Pending and unverified</h3>
          {draft.members.map((m,i)=><fieldset key={i} className="record-grid">
            <legend>Member {i+1}</legend>
            {(["name","email","phone"] as const).map(k=><label key={k}>{human(k)}
              <input type={k==="email"?"email":k==="phone"?"tel":"text"} maxLength={254} required={k==="name"} value={m[k]}
                onChange={e=>change({...draft,members:draft.members.map((x,j)=>j===i?{...x,[k]:e.target.value}:x)})}/></label>)}
            <button type="button" onClick={()=>{if(window.confirm("Remove this unverified member from the draft?"))
              change({...draft,members:draft.members.filter((_,j)=>i!==j)});}}>Remove member {i+1}</button>
          </fieldset>)}
          <button type="button" disabled={draft.members.length+1>=row.max}
            onClick={()=>change({...draft,members:[...draft.members,{name:"",email:"",phone:""}]})}>Add member</button>
          <p role="status">{warning.map(human).join(" · ")}</p>
        </>}
        {reasonInput}
        <div className="ops-bar"><button className="button" disabled={!dirty||!reason}>Save changes</button>
          <button type="button" onClick={discard}>{dirty?"Discard changes":"Cancel"}</button>
          {dirty&&<strong>Unsaved changes</strong>}</div>
      </form>}
      <p className="ops-help">Reported contacts are unverified. {team&&!row.locked&&"Members are pending. "} Comparison highlights changes from the effective record.</p>
      <div aria-hidden="true" className="record-answer record-columns"><strong>Field</strong><strong>Effective</strong><strong>Original</strong>{row.proposal&&<strong>Proposed</strong>}</div>
      {comparison(row).filter(x=>team||x.key!=="collection").map(x=><article key={x.key} className="record-answer" data-change={!!x.change}>
        <strong>{fieldName(row,x.key)} {x.change&&"· "+x.change}</strong>
        <div><small>Effective</small>{x.before||"—"}</div>
        <div><small>Original</small>{x.original||"—"}</div>
        {row.proposal&&<div><small>Proposed</small>{x.after||"—"}</div>}
      </article>)}
      {!edit&&canManage&&(row.proposal||!!row.pairs.length)&&reasonInput}
      {row.proposal&&<section className="desk-panel">
        <h2>Proposed Google changes</h2>
        <p>{row.proposalIssues.map(human).join(" · ")}</p>
        <p>Accepting replaces all effective values, including manual edits. Rejecting keeps the current information.</p>
        {!edit&&canManage&&<div className="ops-bar">
          <button disabled={!reason||row.locked||row.proposalIssues.some(x=>["missing_required","team_size","member_incomplete","invalid_phone"].includes(x))}
            onClick={()=>submit("accept")}>Accept changes</button>
          <button disabled={!reason} onClick={()=>submit("reject")}>Reject changes</button>
        </div>}
      </section>}
      <h2>Contact matches</h2>
      <p className="ops-help">{row.multiple&&"Multiple submissions allowed. "}Effective and pending contacts are hints only. Check both records before deciding.</p>
      {!row.pairs.length&&<p>No matching submissions.</p>}
      {row.pairs.map(p=><article className="desk-panel" key={p.peer}>
        <Link prefetch={false} href={path+"/"+p.peer}>{p.peer}</Link>
        <p>{human(p.state)} · {p.signals.map(x=>x==="email"?"Strong · shared email":"Weak · shared phone").join(" / ")||"No remaining overlap"}</p>
        {p.changed&&<p>Contact evidence changed. Review the previous decision.</p>}
        {canManage&&!edit&&<div className="ops-bar">
          {pairAllowed(row,p,"distinct")&&<>
            <button disabled={!reason||!pairAllowed(row,p,"duplicate")} onClick={()=>submit("duplicate",p)}>Mark current entry as duplicate of linked record</button>
            <button disabled={!reason} onClick={()=>submit("distinct",p)}>Mark distinct</button>
          </>}
          {pairAllowed(row,p,"reopen")&&<button disabled={!reason} onClick={()=>submit("reopen",p)}>Reopen review</button>}
        </div>}
      </article>)}
    </fieldset>
    <section className="desk-panel"><h2>Activity · Latest first</h2>
      {row.history.map((item,i)=><article className="record-row" key={i}>
        <div>{displayTime(item.when)} · {human(item.actor)}<p className="technical">{item.organizer}</p></div>
        <div>{human(item.action)}{item.reason&&" · "+human(item.reason)}<p>{item.peer}</p>{Object.entries(item.transition??{}).map(([k,[from,to]])=><p key={k}>{human(k)} · {human(from)} → {human(to)}</p>)}</div>
        <div>{item.fields?.map(k=>fieldName(row,k)).join(" · ")}</div>
      </article>)}
    </section>
  </>;
}
