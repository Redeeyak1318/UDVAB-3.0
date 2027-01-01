"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { DateTimeInput, validateDateTimes } from "@/components/dashboard/DateTimeInput";
import { Select, TextArea, TextInput } from "@/components/ui";
import { displayTime, fieldTime, publicationLabels } from "@/lib/events/management";
import { describe, type Entry, type SaveResult } from "@/lib/events/programme";
import { saveSchedule } from "./actions";

const types = ["Ceremony","Guest session","Workshop","Performance","Break","Networking","Prize distribution","General","Custom"];

export function Editor({ item, preview, now, close }: {
  item: Entry | null; preview: boolean; now: number; close: (message?: string, review?:string) => void;
}) {
  const panel = useRef<HTMLDialogElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const dirty = useRef(false);
  const lock = useRef(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SaveResult>();
  const linked = item?.source === "event";
  const archived = item?.publication_status === "archived";
  const released = item?.publication_status === "published" || item?.publication_status === "scheduled";
  const info = item && describe(item, now);
  useEffect(() => {
    const dialog = panel.current;
    const opener = document.activeElement;
    dialog?.showModal();
    function leave(e: BeforeUnloadEvent) {
      if (dirty.current || lock.current) { e.preventDefault(); e.returnValue = true; }
    }
    window.addEventListener("beforeunload", leave);
    return () => {
      window.removeEventListener("beforeunload", leave);
      dialog?.close();
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);
  function dismiss() {
    if (!lock.current && (!dirty.current || window.confirm("Discard unsaved schedule changes?"))) close();
  }
  function changed() {
    dirty.current = true;
    if (result) setResult(undefined);
  }
  function error(name: string) {
    const message = result?.errors?.[name];
    return message && <small role="alert">{message}</small>;
  }
  function date(name: "starts_at" | "ends_at" | "published_at" | "expires_at", label: string) {
    return <DateTimeInput name={name} label={label + " · IST"} initial={fieldTime(item?.[name])}
      error={result?.errors?.[name]} onValueChange={changed} />;
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const button = e.nativeEvent instanceof SubmitEvent ? e.nativeEvent.submitter : null;
    if (lock.current || !(button instanceof HTMLButtonElement) || !validateDateTimes(e.currentTarget)) return;
    const form = new FormData(e.currentTarget);
    form.set("action",button.value);
    const override = form.get("schedule_override");
    const status = override ? String(override) : "normal";
    if (!window.confirm(button.textContent + " — " + (linked ? item?.title : form.get("title")) +
        " with " + status + " schedule status?")) return;
    lock.current = true;
    setBusy(true);
    setResult(undefined);
    try {
      const save = () => saveSchedule(item?.source ?? "activity", item?.id ?? null, item?.updated_at ?? null, form);
      let response = await save();
      if (response.warnings && window.confirm(response.message + "\n\n" + response.warnings.join("\n") +
          "\n\nProceed with these conflicts?")) {
        form.set("confirmation", JSON.stringify(response.warnings));
        response = await save();
      }
      if (response.saved) {
        dirty.current = false;
        close(response.message,response.review);
        return;
      }
      setResult(response);
    } catch {
      setResult({ message: "Save not confirmed. Check the schedule before retrying." });
    } finally {
      lock.current = false;
      setBusy(false);
    }
    requestAnimationFrame(() => alert.current?.focus());
  }

  return <dialog ref={panel} className="plan-dialog" aria-labelledby="plan-title"
    onCancel={e => { e.preventDefault(); dismiss(); }}>
    <header><h2 id="plan-title">{preview ? "Private activity preview" : linked ? "Edit event schedule" :
      item ? "Edit activity" : "Create activity"}</h2>
      <button type="button" disabled={busy} onClick={dismiss}>Close ×</button></header>
    {item && info && <div className="plan-meta">
      <p className="technical">{item.source} / {publicationLabels[info.effective]} / {info.state}</p>
      <h3>{item.title}</h3>
      <p>{displayTime(item.starts_at)} – {displayTime(item.ends_at)} · {item.venue || "Venue pending"}</p>
      {preview && <>
        <p>{item.activity_type}{item.schedule_changed && " · Schedule changed"}</p>
        <p className="whitespace-pre-line">{item.description}</p>
        <p>Release · {item.published_at ? displayTime(item.published_at) : "Not set"}</p>
        <p>Expiry · {item.expires_at ? displayTime(item.expires_at) : "Not set"}</p>
      </>}
    </div>}
    {!preview && <form onSubmit={submit} onChange={changed} noValidate aria-busy={busy}>
      <fieldset disabled={busy}>
        {!linked && <>
          <TextInput label="Activity title" name="title" maxLength={180} defaultValue={item?.title} />
          {error("title")}
          <TextInput label="Activity type · choose or type your own" list="plan-types" name="activity_type"
            defaultValue={item?.activity_type ?? "General"} maxLength={80} />
          <datalist id="plan-types">{types.map(type => <option key={type} value={type} />)}</datalist>
          {error("activity_type")}
          <TextArea label="Description (optional)" name="description" maxLength={10000} defaultValue={item?.description ?? ""} />
          {error("description")}
        </>}
        <div className="plan-fields">{date("starts_at","Start")}{date("ends_at","End")}</div>
        <TextInput label="Venue" name="venue" defaultValue={item?.venue ?? ""} maxLength={200} />
        {error("venue")}
        <Select label="Schedule status" name="schedule_override" defaultValue={item?.schedule_override ?? ""}>
          <option value="">Normal schedule</option>
          <option value="postponed">Postponed</option>
          <option value="cancelled">Cancelled</option>
        </Select>
        {error("schedule_override")}
        <label className="flex min-h-11 items-center gap-2">
          <input name="schedule_changed" type="checkbox" defaultChecked={item?.schedule_changed} />Mark schedule changed
        </label>
        {linked ? <p>Registration settings stay unchanged. Deadline · {item?.registration_deadline ?
          displayTime(item.registration_deadline) : "Not set"}</p> :
          !archived && <>
            <div className="plan-fields">{date("published_at","Scheduled release")}{date("expires_at","Optional expiry")}</div>
            <p>Use Schedule to set a future release. Drafts and archives clear both publication times. Duplicating saves this form as a new private draft.</p>
          </>}
        {result && <div ref={alert} tabIndex={-1} role="alert">
          <strong>{result.message}</strong>
          {result.warnings?.map((warning,index) => <p key={index}>{warning}</p>)}
        </div>}
        <div className="plan-tools">
          {linked ? <button className="button" value="reschedule">Save event schedule</button> : <>
            <button value="draft">{archived ? "Restore as draft" : released ? "Unpublish to draft" : "Save draft"}</button>
            {!archived && <>
              <button className="button" value="published">Publish now</button>
              <button value="scheduled">Schedule</button>
              {item && <button value="archived">Archive</button>}
            </>}
            {item && <button value="duplicate">Duplicate as draft</button>}
          </>}
          <button type="button" onClick={dismiss}>Cancel editing</button>
        </div>
      </fieldset>
      {busy && <p role="status">Checking and saving schedule…</p>}
    </form>}
  </dialog>;
}
