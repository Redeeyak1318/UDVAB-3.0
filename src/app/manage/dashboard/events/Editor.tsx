"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { IndustrialStripes, Select, TextArea, TextInput } from "@/components/ui";
import { registrationLabels } from "@/types/event";
import { DateTimeInput, dateTimeCaption, validateDateTimes } from "@/components/dashboard/DateTimeInput";
import { fieldTime, posterLimit, posterSource, posterTypes, root, slugify, uniqueSlug, type OrganizerEvent, type Outcome } from "@/lib/events/management";
import { Poster } from "./Poster";
import { PreviewContent } from "./PreviewContent";
import { validateEvent } from "@/lib/events/editor-validation";
import { saveEvent } from "./actions";

function Entries({ name, label, initial, dirty }: {
  name: string; label: string; initial?: string[] | null; dirty: () => void;
}) {
  const [items, setItems] = useState(() => (initial ?? []).map((text, id) => ({ text, id })));
  const next = useRef(items.length);
  function move(index: number, by: number) {
    const updated = [...items];
    const [item] = updated.splice(index, 1);
    updated.splice(index + by, 0, item);
    setItems(updated);
    dirty();
  }
  return <div className="ops-entries">
    <h3>{label}</h3>
    {items.map(({ id, text }, index) => <div key={id}>
      <TextArea name={name} label={label + " · " + (index + 1)} rows={2} maxLength={1000} defaultValue={text} />
      <button type="button" aria-label={"Move " + label + " entry " + (index + 1) + " up"}
        disabled={!index} onClick={() => move(index, -1)}><ArrowUp size={17} /></button>
      <button type="button" aria-label={"Move " + label + " entry " + (index + 1) + " down"}
        disabled={index === items.length - 1} onClick={() => move(index, 1)}><ArrowDown size={17} /></button>
      <button type="button" aria-label={"Remove " + label + " entry " + (index + 1)}
        onClick={() => { setItems(items.filter(item => item.id !== id)); dirty(); }}><Trash2 size={17} /></button>
    </div>)}
    <button type="button" disabled={items.length >= 50} onClick={() => {
      setItems([...items, { id: next.current++, text: "" }]); dirty();
    }}><Plus size={16} />Add {name === "rules" ? "rule" : "prize"}</button>
  </div>;
}

type Props = { event: OrganizerEvent | null; categories: string[]; slugs: string[]; formUrl: string };

export function Editor(props: Props) {
  // Keep the revision and original values together across background dashboard refreshes.
  const [{ event, formUrl }] = useState(props);
  const [title, setTitle] = useState(event?.title ?? "");
  const [slug, setSlug] = useState(event?.slug ?? "");
  const [custom, setCustom] = useState(!!event);
  const [format, setFormat] = useState<string>(event?.participation_type ?? "");
  const [poster, setPoster] = useState<string | null>(null);
  const [removed, setRemoved] = useState(false);
  const [fileError, setFileError] = useState("");
  const [feedback, setFeedback] = useState<Outcome | null>(null);
  const [snapshot, setSnapshot] = useState<ReturnType<typeof validateEvent>["values"] | null>(null);
  const preview = useRef<HTMLDialogElement>(null);
  const editor = useRef<HTMLFormElement>(null);
  const [caption, setCaption] = useState({ category: event?.category, venue: event?.venue, starts: fieldTime(event?.starts_at) });
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const lock = useRef(false);
  const changed = useRef(false);
  const router = useRouter();
  const src = poster || (removed ? null : posterSource(event));
  const dirty = () => { changed.current = true; };
  function editorData(element: HTMLFormElement) {
    const form = new FormData(element);
    // Omit the browser's empty File before multipart transport can give it a name.
    if (file.current?.files?.length === 0) form.delete("poster");
    return form;
  }

  function showPreview() {
    if (!editor.current || !validateDateTimes(editor.current)) return;
    const form = editorData(editor.current);
    form.set("publication_status", "draft");
    const { values } = validateEvent(form, event, Date.now());
    setSnapshot(values);
    preview.current?.showModal();
  }
  const disabled = busy || !!fileError;
  useEffect(() => () => { if (poster) URL.revokeObjectURL(poster); }, [poster]);
  useEffect(() => {
    function leave(e: BeforeUnloadEvent) {
      if (changed.current) { e.preventDefault(); e.returnValue = true; }
    }
    function navigate(e: MouseEvent) {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (!a || a.target === "_blank" || a.hash || e.ctrlKey || e.metaKey || e.shiftKey || !changed.current) return;
      if (!window.confirm("Leave without saving your changes?")) {
        e.preventDefault(); e.stopPropagation();
      }
    }
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", leave);
      document.removeEventListener("click", navigate, true);
    };
  }, []);
  function error(name: string) {
    const message = feedback?.errors?.[name];
    return message && <small role="alert">{message}</small>;
  }
  function input(name: string, label: string, initial?: string | number | null, type = "text") {
    return <div><TextInput label={label} name={name} type={type} defaultValue={initial ?? ""}
      aria-invalid={!!feedback?.errors?.[name]} step={type === "number" && name === "registration_fee" ? "0.01" : undefined} />
      {error(name)}</div>;
  }
  function date(name: string, label: string, initial?: string | null) {
    return <DateTimeInput name={name} label={label} initial={fieldTime(initial)}
      error={feedback?.errors?.[name]} onValueChange={value => {
        dirty();
        if (name === "starts_at") setCaption(previous => ({ ...previous, starts: value }));
      }} />;
  }
  function area(name: string, label: string, initial?: string | null, rows = 3) {
    return <div className="ops-wide"><TextArea label={label} name={name} rows={rows}
      defaultValue={initial ?? ""} aria-invalid={!!feedback?.errors?.[name]} />{error(name)}</div>;
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current || disabled || !validateDateTimes(e.currentTarget)) return;
    for (const control of Array.from(e.currentTarget.elements)) {
      if (control instanceof HTMLInputElement && control.validity.badInput) {
        control.reportValidity();
        return;
      }
    }
    const button = e.nativeEvent instanceof SubmitEvent ? e.nativeEvent.submitter : null;
    if (!(button instanceof HTMLButtonElement)) return;
    const action = button.value;
    if ((action !== "draft" || (event && event.publication_status !== "draft")) &&
        !window.confirm(button.textContent + " — " + title + "? This will change the saved event and its publication settings.")) return;
    const form = editorData(e.currentTarget);
    form.set("publication_status", action);
    lock.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      let result = await saveEvent(event?.id ?? null, event?.updated_at ?? null, form);
      if (result.warnings && window.confirm(result.message + "\n\n" + result.warnings.join("\n") + "\n\nProceed anyway?")) {
        form.set("confirmation", JSON.stringify(result.warnings));
        result = await saveEvent(event?.id ?? null, event?.updated_at ?? null, form);
      }
      if (result.saved) {
        changed.current = false;
        router.replace(root + "/" + result.saved + "/preview?saved=" + (result.cleanup ? "review" : "yes") + (result.review ? "&draft="+result.review : ""));
        return;
      }
      setFeedback(result);
    } catch {
      setFeedback({ message: "Save not confirmed. Check the event list before trying again." });
    }
    setBusy(false);
    lock.current = false;
    requestAnimationFrame(() => summary.current?.focus());
  }

  return <>
    <div className="desk-heading">
      <h1>{event ? "Edit event" : "Create event"} <IndustrialStripes /></h1>
      <button type="button" onClick={showPreview} disabled={busy}>Preview edits</button>
      <Link href={root}>All events</Link>
    </div>
    <form ref={editor} className="ops-edit" onChange={e => {
      dirty();
      const field = e.target;
      if (field instanceof HTMLInputElement) {
        if (field.name === "category") setCaption({ ...caption, category: field.value });
        if (field.name === "venue") setCaption({ ...caption, venue: field.value });
      }
    }} onSubmit={submit} noValidate autoComplete="off" aria-busy={busy}>
      <fieldset disabled={busy}>
        <section className="desk-panel ops-fields">
          <h2>Basic information</h2>
          <div><TextInput label="Event title" name="title" required value={title} maxLength={180}
            aria-invalid={!!feedback?.errors?.title} onChange={e => {
              setTitle(e.target.value);
              if (!custom) setSlug(uniqueSlug(slugify(e.target.value), new Set(props.slugs)));
            }} />{error("title")}</div>
          <div><TextInput label="Category" name="category" required defaultValue={event?.category} list="ops-categories" />
            <datalist id="ops-categories">{props.categories.map(c => <option value={c} key={c} />)}</datalist>{error("category")}</div>
          <div><TextInput label="Event slug" name="slug" required value={slug}
            onChange={e => { setCustom(true); setSlug(e.target.value); }} />{error("slug")}</div>
          <label className="ops-check"><input type="checkbox" name="is_featured" defaultChecked={event?.is_featured} /> Featured event</label>
          {area("short_description","Short description",event?.short_description)}
          {area("description","Full description",event?.description,6)}
        </section>
        <section className="desk-panel ops-fields">
          <h2>Event poster</h2>
          <div className="ops-wide">
            <label className="field">{src ? "Replace poster" : "Upload poster"}
              <input ref={file} name="poster" type="file" accept={posterTypes.join(",")} onChange={e => {
                const selected = e.target.files?.[0];
                setPoster(null);
                setFileError("");
                if (!selected) return;
                if (!posterTypes.includes(selected.type) || selected.size > posterLimit || !selected.size) {
                  setFileError("Choose a JPEG, PNG or WebP up to 5 MB.");
                  return;
                }
                setPoster(URL.createObjectURL(selected));
                setRemoved(false);
              }} />
            </label>
            <p className="ops-help">JPEG, PNG or WebP · 5 MB maximum · 64–8192 pixels per side, up to 24 MP. Uploaded on save.</p>
            {fileError && <small role="alert">{fileError}</small>}{error("poster")}
            {(src || fileError) && <button type="button" onClick={() => {
              if (file.current) file.current.value = "";
              setRemoved(!poster && !fileError); setPoster(null); setFileError(""); dirty();
            }}><Trash2 size={17} />{poster || fileError ? "Discard selection" : "Remove poster"}</button>}
            {removed && <input type="hidden" name="remove_poster" value="yes" />}
          </div>
          <div className="ops-wide">{input("poster_alt","Poster alternative text", event?.poster_alt)}</div>
        </section>
        <section className="desk-panel ops-fields">
          <h2>Date and venue</h2>
          {date("starts_at","Starts · IST",event?.starts_at)}
          {date("ends_at","Ends · IST",event?.ends_at)}
          {input("venue","Venue",event?.venue)}
          <div><Select label="Schedule status" name="schedule_override" defaultValue={event?.schedule_override ?? ""}>
            <option value="">Automatic</option><option value="postponed">Postponed</option><option value="cancelled">Cancelled</option>
          </Select>{error("schedule_override")}</div>
          <label className="ops-check"><input type="checkbox" name="schedule_changed" defaultChecked={event?.schedule_changed} /> Schedule changed</label>
        </section>
        <section className="desk-panel ops-fields">
          <h2>Participation</h2>
          <div className="ops-wide"><Select name="participation_type" label="Participation format" value={format} onChange={e => setFormat(e.target.value)}>
            <option value="">To be announced</option><option>Individual</option><option>Team</option><option>Individual or team</option>
          </Select>{error("participation_type")}</div>
          {format && format !== "Individual" && <>
            {input("minimum_team_size","Minimum team size",event?.minimum_team_size,"number")}
            {input("maximum_team_size","Maximum team size",event?.maximum_team_size,"number")}
          </>}
          {area("eligibility","Eligibility",event?.eligibility)}
        </section>
        <section className="desk-panel ops-fields">
          <h2>Rules and prizes</h2>
          <Entries name="rules" label="Rules" initial={event?.rules} dirty={dirty} />{error("rules")}
          <Entries name="prizes" label="Prizes" initial={event?.prizes} dirty={dirty} />{error("prizes")}
        </section>
        <section className="desk-panel ops-fields">
          <h2>Registration</h2>
          <div><Select label="Registration required" name="registration_required"
            defaultValue={event?.registration_required == null ? "" : event.registration_required ? "yes" : "no"}>
            <option value="">Unconfirmed</option><option value="yes">Yes</option><option value="no">No · walk-in</option>
          </Select>{error("registration_required")}</div>
          <div><Select label="Registration status" name="registration_status_override" defaultValue={event?.registration_status_override ?? ""}>
            <option value="">Automatic</option>
            {Object.entries(registrationLabels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
          </Select>{error("registration_status_override")}</div>
          <div className="ops-wide">{input("registration_url","Google Forms responder URL",formUrl,"url")}</div>
          {date("registration_opens_at","Opens · IST",event?.registration_opens_at)}
          {date("registration_deadline","Deadline · IST",event?.registration_deadline)}
          <p className="ops-wide ops-help">Automatic opening requires both times and a valid form. For no deadline, select Registration Open. A future opening still applies.</p>
          {input("registration_fee","Fee in ₹ · 0 for free, blank for TBA",event?.registration_fee,"number")}
          <div><Select name="fee_basis" label="Fee basis" defaultValue={event?.fee_basis ?? ""}>
            <option value="">Unconfirmed</option><option value="participant">Per participant</option><option value="team">Per team</option>
          </Select>{error("fee_basis")}</div>
          {area("registration_instructions","Registration instructions",event?.registration_instructions)}
        </section>
        <section className="desk-panel ops-fields">
          <h2>Coordinator</h2>
          {input("coordinator_name","Coordinator name",event?.coordinator_name)}
          {input("coordinator_contact","Approved public contact",event?.coordinator_contact)}
        </section>
      </fieldset>
      <aside className="desk-panel ops-publish">
        <h2>Publishing</h2>
        <Poster src={src} alt="Event poster preview" />
        <div className="ops-live">
          <span className="technical">{caption.category || "Category"}</span>
          <strong>{title || "Untitled event"}</strong>
          <p>{caption.starts ? dateTimeCaption(caption.starts) + " IST" : "Time TBA"} · {caption.venue || "Venue TBA"}</p>
          <button type="button" disabled={busy} onClick={showPreview}>Preview edits</button>
        </div>
        <p className="technical">Current state / {event?.publication_status ?? "Unsaved"}</p>
        <fieldset disabled={busy}>
          {date("published_at","Scheduled release · IST",event?.published_at)}
          {date("expires_at","Optional expiry · IST",event?.expires_at)}
        </fieldset>
        <p className="ops-help">Drafts and archives clear publication times. Release requires both descriptions, start and end times, and venue.</p>
        {event && <Link href={root + "/" + event.id + "/preview"} target="_blank" rel="noopener">Preview saved version ↗</Link>}
        <div tabIndex={-1} ref={summary} role="status">
          {feedback && <p className="ops-note">{feedback.message} {Object.values(feedback.errors ?? {}).join(" ")} {feedback.warnings?.join(" · ")}</p>}
          {busy && <p>{poster ? "Validating poster and saving…" : "Saving event…"}</p>}
        </div>
        <button type="submit" disabled={disabled} value="draft">{event?.publication_status === "archived" ? "Restore as draft" :
          event && event.publication_status !== "draft" ? "Unpublish to draft" : "Save draft"}</button>
        <button type="submit" disabled={disabled} value="published" className="button">Publish now</button>
        <button type="submit" disabled={disabled} value="scheduled">Schedule publication</button>
        {event && event.publication_status !== "archived" && <button type="submit" disabled={disabled} value="archived">Archive</button>}
      </aside>
    </form>
    <dialog className="ops-dialog" ref={preview} aria-labelledby="edit-preview-title">
      <header className="ops-bar">
        <h2 id="edit-preview-title">Unsaved preview</h2>
        <button className="button" onClick={() => preview.current?.close()}>Back to editing</button>
      </header>
      {snapshot && <PreviewContent event={snapshot} source={src} status="Checked after saving" />}
    </dialog>
  </>;
}
