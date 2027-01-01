"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { IndustrialStripes, Select, TextArea, TextInput } from "@/components/ui";
import { DateTimeInput, validateDateTimes } from "@/components/dashboard/DateTimeInput";
import { Body } from "@/components/updates/Body";
import { UpdateImage } from "@/components/updates/UpdateImage";
import { categories } from "@/types/announcement";
import { fieldTime, slugify, uniqueSlug, posterLimit, posterTypes } from "@/lib/events/management";
import { privateImage, updatesRoot as root } from "@/lib/updates";
import type { ManagedUpdates } from "@/services/managed-updates";
import { saveUpdate } from "./actions";

type Props={item?:ManagedUpdates["item"];choices:ManagedUpdates["choices"];taken:string[]};
export function Editor({item,choices,taken}:Props) {
  const [base]=useState(item);
  const [slug,setSlug]=useState(base?.slug ?? "");
  const custom=useRef(!!base);
  const [category,setCategory]=useState<string>(base?.category ?? "announcements");
  const [query,search]=useState("");
  const [event,select]=useState(base?.related_event_id ?? "");
  const related=choices.find(row=>row.id===event);
  const [image,setImage]=useState("");
  const [remove,setRemove]=useState(false);
  const src=image || (!remove && privateImage(base));
  const [problem,warn]=useState("");
  const [message,report]=useState("");
  const [reviewRequired,requireReview]=useState(false);
  const [busy,setBusy]=useState(false);
  const [preview,show]=useState<FormData>();
  const dialog=useRef<HTMLDialogElement>(null);
  const fileInput=useRef<HTMLInputElement>(null);
  const editor=useRef<HTMLFormElement>(null);
  const changed=useRef(false), lock=useRef(false);
  const router=useRouter();
  const conflict=item?.updated_at!==base?.updated_at;
  function dirty(){changed.current=true;}
  useEffect(()=>()=>{if(image) URL.revokeObjectURL(image);},[image]);
  useEffect(() => {
    function leave(e:BeforeUnloadEvent) {
      if(changed.current){e.preventDefault();e.returnValue=true;}
    }
    function navigate(e:MouseEvent) {
      const link=e.target instanceof Element ? e.target.closest("a") : null;
      if(link && !link.hash && link.target!=="_blank" && !e.ctrlKey && !e.metaKey && changed.current &&
        !window.confirm("Leave without saving your changes?")) {e.preventDefault();e.stopPropagation();}
    }
    window.addEventListener("beforeunload",leave);
    document.addEventListener("click",navigate,true);
    return ()=>{window.removeEventListener("beforeunload",leave);document.removeEventListener("click",navigate,true);};
  },[]);
  async function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const button=(e.nativeEvent as SubmitEvent).submitter;
    if (!(button instanceof HTMLButtonElement) || lock.current || conflict || problem || !validateDateTimes(e.currentTarget)) return;
    if ((button.value!=="draft" || (base && base.status!=="draft")) && !window.confirm(button.textContent+" for this update?")) return;
    const form=new FormData(e.currentTarget);
    if (!fileInput.current?.files?.length) form.delete("image");
    form.set("status",button.value);
    lock.current=true;setBusy(true);report("");
    try {
      const outcome=await saveUpdate(base?.id ?? null,base?.updated_at ?? null,"save",form);
      if(outcome.saved){
        changed.current=false;
        router.replace(root+"/"+outcome.saved+"/preview?saved="+(outcome.cleanup?"review":"yes"));
        return;
      }
      if(outcome.review) requireReview(true);
      report(outcome.message);
    } catch {report("Save not confirmed. Check the updates directory before retrying.");}
    lock.current=false;setBusy(false);
  }
  function previewField(name:string){return String(preview?.get(name) ?? "");}
  return <>
    <header className="ops-bar"><h1>{base?"Edit update":"New update"} <IndustrialStripes/></h1><Link href={root}>All updates</Link></header>
    {item?.automatic && <p className="ops-note">Automatic schedule draft. {item.stale ?
      "The schedule changed again. Review the latest times and venue before publishing." :
      "Check the schedule before publishing. Saving edits preserves your version."}</p>}
    <form ref={editor} className="ops-edit" onSubmit={submit} onChange={dirty} noValidate aria-busy={busy}>
      <fieldset disabled={busy}>
        <section className="desk-panel ops-fields">
          <h2>Basic information</h2>
          <TextInput label="Title" name="title" required maxLength={300} defaultValue={base?.title} onChange={e=>{
            if(!custom.current)setSlug(uniqueSlug(slugify(e.target.value),new Set(taken)));
          }}/>
          <TextInput label="URL slug" name="slug" value={slug} required maxLength={140} onChange={e=>{custom.current=true;setSlug(e.target.value);}}/>
          {taken.includes(slug) && <p role="alert">This slug is already in use.</p>}
          <Select name="category" label="Category" value={category} onChange={e=>setCategory(e.target.value)}>
            {Object.entries(categories).map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </Select>
          <div className="ops-wide"><TextArea name="excerpt" label="Short excerpt" rows={3} maxLength={1000} defaultValue={base?.excerpt}/></div>
          <div className="ops-wide"><TextArea name="content" label="Full announcement" rows={10} maxLength={50000} defaultValue={base?.content}/>
            <p className="ops-help">Separate paragraphs with blank lines. Start list lines with “- ” or “1. ”. HTML displays as plain text.</p></div>
        </section>
        <section className="desk-panel ops-fields">
          <h2>Optional image</h2>
          <label className="ops-wide">JPEG, PNG or WebP · 5 MB max · 64–8192 px per side · up to 24 MP
            <input ref={fileInput} type="file" name="image" accept={posterTypes.join(",")} onChange={e=>{
              const file=e.target.files?.[0];
              const invalid=file && (!posterTypes.includes(file.type) || !file.size || file.size>posterLimit);
              warn(invalid?"Choose a non-empty JPEG, PNG or WebP up to 5 MB.":"");
              setImage(file && !invalid?URL.createObjectURL(file):"");
              if(file)setRemove(false);
            }}/></label>
          {problem && <p role="alert">{problem}</p>}
          {(image || problem) && <button type="button" onClick={()=>{
            if (fileInput.current) fileInput.current.value="";
            setImage("");warn("");dirty();
          }}>Discard selection</button>}
          {src && <UpdateImage src={src} alt="Announcement preview" eager/>}
          {base?.image_path && !image && <label className="ops-check"><input type="checkbox" name="remove" checked={remove}
            onChange={e=>setRemove(e.target.checked)}/>Remove saved image</label>}
          <div className="ops-wide"><TextInput label="Alternative text" name="image_alt" maxLength={500} defaultValue={base?.image_alt ?? ""}/></div>
        </section>
        <section className="desk-panel ops-fields">
          <h2>Relationships</h2>
          <TextInput type="search" label="Search events" value={query} onChange={e=>search(e.target.value)}/>
          <Select label="Related event" name="related_event_id" value={event} onChange={e=>select(e.target.value)}>
            <option value="">No event</option>
            {choices.filter(row=>row.id===event || row.title.toLowerCase().includes(query.trim().toLowerCase())).map(row=>
              <option key={row.id} value={row.id}>{row.title} · {row.status}</option>)}
          </Select>
          {item?.activity && <p className="ops-wide">Linked activity · {item.activity.title} · {item.activity.status}</p>}
          {((event && related?.status!=="published") || (item?.activity && item.activity.status!=="published")) &&
            <p className="ops-wide ops-note">This notice stays hidden until all linked items are public.</p>}
          {category==="results" && <p>Results require a related event.</p>}
          <div className="ops-wide" hidden={category==="registrations"}>
            <TextInput name="external_url" type="url" label="Optional HTTPS link" disabled={category==="registrations"} defaultValue={base?.external_url ?? ""}/>
          </div>
          {category==="registrations" && <p className="ops-wide">Choose an event before publishing. Only its eligible registration form can be used.</p>}
        </section>
        <section className="desk-panel ops-fields"><h2>Priority</h2>
          <label className="ops-check"><input type="checkbox" name="is_pinned" defaultChecked={base?.is_pinned}/>Pin above regular notices</label>
          <label className="ops-check"><input type="checkbox" name="is_urgent" defaultChecked={base?.is_urgent}/>Mark urgent for public attention</label>
          <p className="ops-help ops-wide">The Urgent category always appears in urgent updates. Pinning only affects order.</p>
        </section>
      </fieldset>
      <aside id="publishing" className="desk-panel ops-publish">
        <h2>Publishing</h2>
        <p className="technical">{item?.status ?? "Unsaved"} / IST</p>
        <DateTimeInput name="published_at" label="Scheduled release" initial={fieldTime(base?.published_at)} onValueChange={dirty}/>
        <DateTimeInput name="expires_at" label="Optional expiry" initial={fieldTime(base?.expires_at)} onValueChange={dirty}/>
        <p className="ops-help">Drafts and archives clear release and expiry. Publishing requires both descriptions and image alt text if applicable.</p>
        {(item?.stale || reviewRequired) && <div className="ops-note">
          <Link href="/manage/dashboard/schedule" target="_blank" rel="noopener">Check current schedule ↗</Link>
          <label className="ops-check"><input type="checkbox" name="reviewed_schedule" value="yes"/>
            I checked the revised schedule before publishing</label>
        </div>}
        <button type="button" disabled={busy} onClick={()=>{
          if(editor.current){show(new FormData(editor.current));dialog.current?.showModal();}
        }}>Preview edits</button>
        <div role="status">{conflict?"A newer version exists. Copy your changes before reopening.":busy?"Saving…":message || problem}</div>
        <button value="draft" disabled={busy || conflict}>{base?.status==="archived"?"Restore as draft":base && base.status!=="draft"?"Unpublish to draft":"Save draft"}</button>
        <button value="published" className="button" disabled={busy || conflict}>Publish now</button>
        <button value="scheduled" disabled={busy || conflict}>Schedule publication</button>
        {base && base.status!=="archived" && <button value="archived" disabled={busy || conflict}>Archive</button>}
      </aside>
    </form>
    <dialog ref={dialog} className="ops-dialog" aria-label="Unsaved preview">
      <header className="ops-bar"><h2>Preview edits</h2><button className="button" onClick={()=>dialog.current?.close()}>Back to editing</button></header>
      <p className="technical">{category} {preview?.has("is_pinned") && "· Pinned"} {preview?.has("is_urgent") && "· Urgent"}</p>
      <h2>{previewField("title")}</h2><p>{previewField("excerpt")}</p>
      {src && <UpdateImage src={src} alt={previewField("image_alt")} eager/>}
      <Body text={previewField("content")}/><p>{related?.title} {previewField("external_url")}</p>
    </dialog>
  </>;
}
