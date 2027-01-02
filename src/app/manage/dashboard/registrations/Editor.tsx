"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { RegistrationFields } from "@/components/dashboard/RegistrationFields";
import { validateDateTimes } from "@/components/dashboard/DateTimeInput";
import { registrations } from "@/components/dashboard/navigation";
import { displayTime, type OrganizerEvent, type Outcome } from "@/lib/events/management";
import { updateRegistration } from "./actions";

export function Editor(props:{event:OrganizerEvent;locked:boolean;formUrl:string}) {
  const [{event,formUrl}] = useState(props);
  const [feedback,setFeedback] = useState<Outcome>();
  const [busy,setBusy] = useState(false);
  const changed = useRef(false), lock = useRef(false);
  const router = useRouter();
  const conflict = event.updated_at !== props.event.updated_at;
  function dirty() { changed.current = true; }
  useEffect(()=>{
    function leave(e:BeforeUnloadEvent) {
      if (changed.current) { e.preventDefault(); e.returnValue = true; }
    }
    function navigate(e:MouseEvent) {
      const link = e.target instanceof Element && e.target.closest("a");
      if (link && link.target !== "_blank" && !e.ctrlKey && !e.metaKey && changed.current &&
          !window.confirm("Discard unsaved registration changes?")) {
        e.preventDefault(); e.stopPropagation();
      }
    }
    window.addEventListener("beforeunload",leave);
    document.addEventListener("click",navigate,true);
    return ()=>{
      window.removeEventListener("beforeunload",leave);
      document.removeEventListener("click",navigate,true);
    };
  },[]);
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current || conflict || !validateDateTimes(e.currentTarget)) return;
    const data = new FormData(e.currentTarget);
    lock.current=true;
    setBusy(true);
    try {
      const outcome = await updateRegistration(event.id,event.updated_at,"save",data);
      if (outcome.saved) {
        changed.current=false;
        router.replace(registrations+"?saved=1");
        return;
      }
      setFeedback(outcome);
    } catch {setFeedback({message:"Save not confirmed. Check your connection before retrying."});}
    lock.current=false;
    setBusy(false);
  }
  return <>
    <header className="ops-bar"><h1>Registration settings</h1><Link href={registrations}>All registrations</Link></header>
    <form className="ops-edit" onSubmit={submit} onChange={dirty} noValidate autoComplete="off">
      <fieldset disabled={busy}>
        <section className="desk-panel ops-fields"><h2>Registration</h2>
          <RegistrationFields locked={props.locked} event={event} formUrl={formUrl} feedback={feedback} dirty={dirty}/>
        </section>
        <section className="desk-panel ops-fields"><h2>Participation</h2>
          <RegistrationFields participation event={event} feedback={feedback} dirty={dirty}/>
        </section>
      </fieldset>
      <aside className="desk-panel ops-publish">
        <h2>{event.title}</h2><p>{displayTime(event.starts_at)} · {event.venue || "Venue TBA"}</p>
        {event.schedule_override && <p className="ops-note">Event {event.schedule_override}. Registration is blocked.</p>}
        <p className="ops-help">Publication, schedule and registration windows still apply. Saving changes updates the existing event.</p>
        <p role="status">{conflict ? "A newer version exists. Copy your edits before reopening." : busy ? "Saving…" : feedback?.message}</p>
        <button className="button" disabled={busy || conflict}>Save settings</button>
        <Link href={registrations}>Cancel</Link>
      </aside>
    </form>
  </>;
}
