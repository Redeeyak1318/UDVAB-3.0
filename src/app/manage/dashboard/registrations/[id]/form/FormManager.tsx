"use client";

import Link from "next/link";
import {useEffect,useLayoutEffect,useRef,useState,useTransition} from "react";
import {RowActions} from "@/components/dashboard/RowActions";
import {IndustrialStripes,Select,TextInput} from "@/components/ui";
import {registrations} from "@/components/dashboard/navigation";
import {displayTime} from "@/lib/events/management";
import {changes,compatible,contextChanged,customKey,failures,initialMapping,mandatory,reconcileMembers,registry,
  suggest,supported,validate,type Command,type Context,type Mapping,type Operation,type Source,
  type Structure,type Workspace} from "@/lib/google/mapping";
import {changeForm} from "./actions";

const discarded="Unsaved changes discarded.";

function format(c:Context) {
  return (c.format??"Format pending")+(c.format==="Team"?" · "+(c.min??"?")+"–"+(c.max??"?")+" including leader":"");
}
function Summary({s}:{s:Structure}) {
  const label=(flag:boolean|null)=>flag===null?"Unverified":flag?"Yes":"No";
  return <div className="ops-note">
    <h2>{s.title}</h2>
    <p>{s.questions.length} questions · Email collection · {s.email}</p>
    <p>Published · {label(s.published)} / Accepting · {label(s.accepting)}</p>
    {s.accepting===false && <strong>Google is not accepting responses. Mapping can still be prepared.</strong>}
    {(s.published===null || s.accepting===null) && <p>Submission availability is unverified. Check Google Forms directly.</p>}
    <a href={s.uri} target="_blank" rel="noreferrer" className="underline">{s.uri}</a>
    <p className="ops-help">Last metadata read succeeded. Response access has not been tested.</p>
  </div>;
}
function status(f:Source,c:Context) {
  if (f.archived) return "Archived";
  if (f.failure==="lost") return "Access lost";
  if (f.failure==="authorization") return "Authorization required";
  if (f.failure) return "Verification unavailable";
  if (!f.versions.length) return "Awaiting mapping";
  if (f.review || contextChanged(f.context,c)) return "Review required";
  return f.active?"Ready to sync":"Awaiting activation";
}
function SummaryFields({s,m}:{s:Structure;m:Mapping}) {
  return <ul>{m.fields.map(x=><li key={x.id}>
    {s.questions.find(q=>q.id===x.id)?.title || x.id} → {x.field||"Unmapped"}{x.required?" · required":""}
  </li>)}</ul>;
}

export function FormManager({initial,canSync}:{initial:Workspace;canSync:boolean}) {
  const [w,setWorkspace]=useState(initial);
  const [selected,select]=useState(initial.forms[0]?.id??"");
  const [input,setInput]=useState("");
  const [preview,show]=useState<{data:Structure;hash:string}|null>(null);
  const [message,report]=useState("");
  const [edits,edit]=useState<Mapping|null>(null);
  const f=w.forms.find(x=>x.id===selected);
  const saved:Mapping=f?initialMapping(f):{members:"later",fields:[]};
  const m=edits??saved;
  const dirty=m.members!==saved.members || m.fields.length!==saved.fields.length ||
    m.fields.some((x,i)=>x.id!==saved.fields[i].id || x.field!==saved.fields[i].field || x.required!==saved.fields[i].required);
  const discardPosition=useRef<number|null>(null);
  useLayoutEffect(()=>{
    if (!dirty && discardPosition.current!==null) {
      window.scrollTo({top:discardPosition.current,behavior:"instant"});
      discardPosition.current=null;
    }
  },[dirty]);
  useEffect(()=>{
    if (message!==discarded) return;
    const timer=window.setTimeout(()=>report(current=>current===discarded?"":current),3000);
    return ()=>window.clearTimeout(timer);
  },[message]);
  const [replace,allow]=useState(false);
  const [query,search]=useState("");
  const [filter,filterBy]=useState("");
  const [page,go]=useState(0);
  const [busy,start]=useTransition();
  const [conflicted,setConflict]=useState(false);
  const [before,remember]=useState<Structure|null>(null);
  const c=w.context;
  const path=registrations+"/"+w.id;
  const s=f?.snapshot;
  const last=f?.versions[0];
  const baseline=last?.snapshot??before;
  const delta=s && baseline ? changes(baseline,s):[];
  const choices=registry(c,m.members);
  const stale=reconcileMembers(m,c);
  function changeMembers(mode:Mapping["members"]) {
    const {mapping,removed}=reconcileMembers(m,c,mode);
    if (removed.length && !window.confirm("Clear these incompatible assignments? "+removed.join(", ")+
      ". The questions will be unmapped. All other edits will be kept.")) return;
    update(mapping);
  }
  const check=s?validate(s,c,m):null;
  const questions=s?.questions??[];
  const rows=questions.map((q,i)=>{
    const x=m.fields[i];
    const issue=check?.issues.get(q.id);
    const state=x.field==="ignore"?"Ignored":x.field?"Mapped":"Unmapped";
    return {q,x,issue,state,hint:suggest(q,choices)};
  });
  const visible=rows.filter(({q,state,issue})=>
    (!filter || filter===state || (filter==="Problems" && issue)) &&
    [q.title,q.group,q.section,q.kind].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const pages=Math.max(1,Math.ceil(visible.length/12));
  const index=Math.min(page,pages-1);
  const mismatch=s?.uri!==w.url;
  const active=w.forms.find(x=>x.active);
  useEffect(()=>{
    if (!dirty) return;
    function leave(e:BeforeUnloadEvent) {e.preventDefault();e.returnValue=true;}
    function navigate(e:MouseEvent) {
      if (e.target instanceof Element && e.target.closest("a:not([target])") &&
        !window.confirm("Leave without saving your mapping?")) {e.preventDefault();e.stopPropagation();}
    }
    window.addEventListener("beforeunload",leave);
    document.addEventListener("click",navigate,true);
    return ()=>{window.removeEventListener("beforeunload",leave);document.removeEventListener("click",navigate,true);};
  },[dirty]);
  function reset(id:string) {
    select(id);edit(null);allow(false);remember(null);go(0);search("");filterBy("");
  }
  function update(mapping:Mapping) {edit(mapping);report("");}
  function discard() {
    if (!dirty || busy || conflicted || !f || f.archived) return;
    if (!window.confirm("Discard unsaved mapping changes and return to the last saved state?")) return;
    discardPosition.current=window.scrollY;
    // A null edit uses initialMapping on the same revision without resetting the view.
    edit(null);
    report(discarded);
  }
  function restoreConfirmed() {
    if (!f || f.archived || !last || busy || conflicted) return;
    if (!window.confirm("Replace local selections with confirmed version "+last.number+"? Your saved draft will stay unchanged until you save.")) return;
    const restored=initialMapping({...f,draft:null});
    const ids=new Set(questions.map(q=>q.id));
    const obsolete=last.mapping.fields.filter(x=>x.field && x.field!=="ignore" && !ids.has(x.id));
    const problems=validate(f.snapshot,c,restored).issues.size;
    update(restored);
    report("Confirmed mapping restored locally."+
      (obsolete.length?" Removed questions skipped · "+obsolete.length+". See structure changes.":"")+
      (problems?" Questions needing review · "+problems+". Use the Problems filter.":""));
  }
  function clearMappings() {
    if (!f || f.archived || busy || conflicted) return;
    if (!window.confirm("Clear all local selections, ignored questions and required flags? Member collection mode will stay the same.")) return;
    update({members:m.members,fields:questions.map(q=>({id:q.id,field:"",required:false}))});
    report("Mappings cleared locally.");
  }
  function run(op:Operation) {
    if (busy || conflicted) return;
    if (op==="draft" && stale.removed.length) {
      report("Review incompatible assignments before saving the draft.");
      return;
    }
    if (op==="approve" && !window.confirm("Approve this form for this event? Authorized form managers will be able to view its questions.")) return;
    if (op==="archive" && !window.confirm("Archive this connection? Unsaved edits will be discarded. The public URL and registration settings will remain unchanged.")) return;
    if (op==="confirm" && !window.confirm("Confirm this mapping as a new version? Public registration settings stay unchanged.")) return;
    if (op==="activate" && !window.confirm("Confirm and activate "+s?.title+"? "+
      (active && active.id!==f?.id?"This archives "+active.snapshot.title+". ":"")+
      (mismatch?"The event will use the displayed official URL.":"The public URL stays unchanged."))) return;
    const command:Command={event:w.id,revision:w.revision,op,connection:f?.id,
      input:op==="inspect" || op==="approve" ? input : undefined, fingerprint:preview?.hash,replace,mapping:m};
    report("");
    start(async()=>{
      try {
        const r=await changeForm(command);
        if (r.conflict) {
          setConflict(true);
          report(r.message);
          return;
        }
        if (r.preview && r.fingerprint) show({data:r.preview,hash:r.fingerprint});
        if (r.workspace) {
          setWorkspace(r.workspace);
          if (r.saved) {
            reset(r.selected??selected);
            if (op==="approve") {show(null);setInput("");}
          } else {
            const next=r.workspace.forms.find(x=>x.id===selected);
            if (next && s) {
              remember(s);
              allow(false);
              if (!dirty) edit(null);
              else edit({members:m.members,fields:next.snapshot.questions.map(q=>
                m.fields.find(x=>x.id===q.id)??{id:q.id,field:"",required:false})});
            }
          }
        }
        report(r.message);
      } catch {report("Request not confirmed. Check access and compare a fresh copy before retrying.");}
    });
  }
  return <div className="form-map">
    <header className="ops-bar"><h1>Form mapping <IndustrialStripes/></h1>
      <Link href={registrations}>Registrations</Link>
      {canSync && <Link href={path+"/sync"} prefetch={false}>Registration sync</Link>}
      <Link href={path+"/edit"}>Settings</Link>
      {w.policyAccess && <Link href={path+"/policy"}>Policy</Link>}
      {w.owner && <Link href={registrations+"/forms"} prefetch={false}>OAuth connection</Link>}
    </header>
    <section className="desk-panel">
      <h2>{w.title}</h2>
      <p>{format(c)} · Policy {c.compatible?"compatible":c.policy?"needs review":"missing"}</p>
      <p className="ops-help">Public registration URL · {w.url||"Not set"}</p>
      {c.format==="Team" && <p>Include the leader in team size. Map a required team name and leader name. Verified respondent email belongs to the leader.</p>}
      <p>{active?"Active connection · "+active.snapshot.title:"Disconnected"} · Manual checks only. Ready to sync describes configuration only. Mapping changes do not import responses.</p>
    </section>
    <div className="map-status" role="status">
      {busy?"Working…":message}
      {conflicted && <a className="underline" href={path+"/form"} target="_blank" rel="noopener"> Open latest in a new tab</a>}
      {dirty && !conflicted && f && !f.archived && <>
        <span> Unsaved changes</span>
        <button type="button" className="button" disabled={busy} onClick={()=>run("draft")}>Save draft</button>
        <button type="button" disabled={busy} onClick={discard}>Discard changes</button>
      </>}
    </div>
    <fieldset disabled={busy || conflicted} aria-busy={busy}>
      <legend className="sr-only">Form connection and questions</legend>
      {w.owner && <details className="desk-panel" open={!w.forms.length || undefined}>
        <summary>01 / Connect or restore a form</summary>
        <p>Open Google Forms in edit mode and copy the address ending in /edit. Share the form with udvab.ieeedu@gmail.com if another account owns it.</p>
        <TextInput label="Editor URL or form ID" value={input} maxLength={1024} onChange={e=>{setInput(e.target.value);show(null);}}/>
        <button type="button" disabled={!input.trim() || dirty} onClick={()=>run("inspect")}>Inspect form</button>
        {preview && <><Summary s={preview.data}/>
          <button className="button" disabled={dirty} onClick={()=>run("approve")}>Approve connection</button></>}
      </details>}
      {w.forms.length>0 && <Select label="Event connections" value={selected} onChange={e=>{
        if (!dirty || window.confirm("Discard unsaved edits?")) {reset(e.target.value);report("");}
      }}>{w.forms.map(x=><option key={x.id} value={x.id}>{x.snapshot.title} · {x.active?"Active · ":""}{status(x,c)}</option>)}</Select>}
      {!f && <p className="ops-note">No approved connection. The Owner must inspect and approve a form first.</p>}
      {f && s && check && <>
        <section className="desk-panel">
          <h2>{status(f,c)}{f.draft?" · Draft saved":""}</h2>
          <p>{f.active?"Active":"Inactive"} · {f.versions.length} confirmed versions</p>
          <p>Last successful check · {displayTime(f.checked)}</p>
          <p>Last attempt · {displayTime(f.attempted)}</p>
          {f.failure && <p role="alert">{failures[f.failure]}</p>}
          <Summary s={s}/>
          {f.archived ? <p>Archived {displayTime(f.archived)}</p> :
            <div className="ops-bar"><button onClick={()=>run("refresh")}>Refresh structure</button>
              {w.owner && <button onClick={()=>run("archive")}>Disconnect and archive</button>}</div>}
          {delta.length>0 && <details open><summary>Structure changes · {delta.length}</summary>
            <ul>{delta.map((line,i)=><li key={i}>{line}</li>)}</ul></details>}
          {f.context && contextChanged(f.context,c) && <p className="ops-note">Configuration changed · {format(f.context)} → {format(c)}. Review team requirements, fee and policy before confirmation.</p>}
        </section>
        {!f.archived && <>
          <section className="desk-panel">
            <h2>02 / Map questions</h2>
            <p>Identity · {s.email==="VERIFIED"?"Verified respondent email":"Verified email required"} · {c.format==="Team"?"Leader":"Participant"}</p>
            {c.format==="Team" && <Select label="Additional member details" value={m.members} onChange={e=>changeMembers(e.target.value==="now"?"now":"later")}>
              <option value="later">Collect later · invitations deferred</option>
              <option value="now">Collect now · member 1 follows the leader</option></Select>}
            {stale.removed.length>0 && <div className="ops-note">
              <p>These assignments no longer fit the event. Clear them before saving a draft, then remap or ignore each question.</p>
              <button type="button" onClick={()=>changeMembers(m.members)}>Review incompatible assignments ({stale.removed.length})</button>
            </div>}
            <p className="ops-help">Custom fields use a stable key per question. Select suggestions manually. Custom answers and transaction references are informational only. * marks required questions.</p>
            <div className="ops-fields">
              <TextInput label="Find a question" type="search" value={query} onChange={e=>{search(e.target.value);go(0);}}/>
              <Select label="Show" value={filter} onChange={e=>{filterBy(e.target.value);go(0);}}>
                <option value="">All questions</option>
                {["Mapped","Unmapped","Ignored","Problems"].map(v=><option key={v}>{v}</option>)}
              </Select>
            </div>
            <p>{rows.filter(r=>r.state==="Mapped").length} mapped · {rows.filter(r=>r.state==="Ignored").length} ignored · {rows.length} total</p>
            {!visible.length && <p>No questions to display. Check the form or clear your search and filter.</p>}
            {visible.slice(index*12,index*12+12).map(({q,x,hint,issue,state})=>{
              const required=mandatory(c,m.members,x.field);
              const custom=customKey(q);
              const allowed=[...choices].filter(([key])=>compatible(q,key));
              if (supported(q) && custom.length<=80) allowed.push([custom,"Custom · this question"]);
              function assign(field:string,needed=false) {
                update({...m,fields:m.fields.map(a=>a.id===q.id?{id:q.id,field,required:needed}:a)});
              }
              return <article key={q.id} className="ops-fields">
                <div>
                  <p className="technical">{q.kind} · {state}</p>
                  <strong>{q.title||"Untitled question"}{q.required?" *":""}</strong>
                  <p className="ops-help">{[q.section,q.group,q.options.join(" / ")].filter(Boolean).join(" · ")}</p>
                  {!supported(q) && <p>Unsupported. Explicitly ignore this item. Files are never retrieved.</p>}
                  {hint && !x.field && <p>Suggested · {choices.get(hint)}</p>}
                  {issue && <p className="map-error">{issue}</p>}
                </div>
                <div>
                  <Select label={"Field for "+(q.title||q.id)} value={x.field} onChange={e=>assign(e.target.value)}>
                    <option value="">Unmapped</option><option value="ignore">Ignore</option>
                    {x.field && x.field!=="ignore" && !allowed.some(([k])=>k===x.field) && <option disabled value={x.field}>Review · {x.field}</option>}
                    {allowed.map(([key,label])=><option key={key} value={key}>{label}{mandatory(c,m.members,key)?" *":""}</option>)}
                  </Select>
                  {state==="Mapped" && <label className="ops-check"><input type="checkbox" disabled={required} checked={required||x.required} onChange={e=>assign(x.field,e.target.checked)}/>Required for registration</label>}
                </div>
              </article>;
            })}
            {pages>1 && <div className="ops-bar">
              <button disabled={!index} onClick={()=>go(index-1)}>Previous</button> {index+1} / {pages}
              <button disabled={index>=pages-1} onClick={()=>go(index+1)}>Next</button>
            </div>}
            <div className="ops-bar mapping-actions">
              <button type="button" className="button" onClick={()=>run("draft")}>Save draft</button>
              <button type="button" disabled={!dirty} onClick={discard}>Discard changes</button>
              <RowActions title="question mapping">
                {last && <button type="button" onClick={restoreConfirmed}>Restore confirmed mapping</button>}
                <button type="button" onClick={clearMappings}>Clear all mappings</button>
              </RowActions>
            </div>
          </section>
          <section className="desk-panel">
            <h2>03 / Review{w.owner?" and activate":""}</h2>
            <p>{c.format==="Team"?"Member collection · "+m.members:format(c)} · {s.email} email collection</p>
            <details><summary>Mapping summary</summary><SummaryFields s={s} m={m}/></details>
            {check.errors.map(x=><p className="map-error" key={x}>{x}</p>)}
            {check.warnings.map(x=><p className="ops-note" key={x}>{x}</p>)}
            <p>Current URL · {w.url||"Missing"}</p><p>Official URL · {s.uri}</p>
            {mismatch ? <>
              <p>{w.url?.startsWith("https://forms.gle/")?"Short link equivalence cannot be verified. ":""}Only the Owner can apply the official URL during activation.</p>
              {w.automaticRisk && <p>Close registration explicitly before adding the URL to this automatic window.</p>}
              {w.owner && <label className="ops-check"><input type="checkbox" checked={replace} onChange={e=>allow(e.target.checked)}/>Use this official URL for public registration on activation</label>}
            </>:<p>Public URL matches.</p>}
            <div className="ops-bar">
              <button disabled={!!check.errors.length || (mismatch && f.active)} onClick={()=>run("confirm")}>Confirm mapping</button>
              {w.owner && (!f.active || mismatch) && <button className="button" disabled={!!check.errors.length || (mismatch && (!replace||w.automaticRisk))} onClick={()=>run("activate")}>
                04 / {active && !f.active?"Replace active form":"Activate"}</button>}
            </div>
          </section>
        </>}
        <section className="desk-panel"><h2>Version history</h2>
          {!f.versions.length && <p>No confirmed versions.</p>}
          {f.versions.map(v=><details key={v.number}><summary>Version {v.number} · {displayTime(v.date)}</summary>
            <p>{v.snapshot.title} · {format(v.context)} · Members {v.mapping.members} · {v.snapshot.email}</p>
            <p>{v.snapshot.uri}</p>
            <SummaryFields s={v.snapshot} m={v.mapping}/></details>)}
        </section>
      </>}
    </fieldset>
    {message && <p className="ops-note">{message}</p>}
  </div>;
}
