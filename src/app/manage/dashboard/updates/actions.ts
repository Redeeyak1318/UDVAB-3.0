"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireOrganizer } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";
import { eventId, fieldTime, type Outcome } from "@/lib/events/management";
import { safeLink, type UpdateRow } from "@/lib/updates";
import { categories } from "@/types/announcement";
import { origins, updateFields } from "@/services/managed-updates";
import { downloadPoster, uploadPoster, retirePoster, PosterError } from "@/services/event-posters";

const bucket = "announcement-images";
const conflict = "Update changed or unavailable. Review the latest version in another tab before saving.";
const cleanup = " Check Storage for an unused upload.";
class Invalid extends Error {}

function parse(form: FormData, current: UpdateRow | null) {
  function text(key:string,max=200) {
    const entry = form.get(key) ?? "";
    if (typeof entry!=="string" || entry.includes("\0") || entry.trim().length>max)
      throw new Invalid("Check "+key.replaceAll("_"," ")+" (maximum "+max+" characters).");
    return entry.trim();
  }
  function date(key:"published_at"|"expires_at") {
    const value=text(key);
    if (!value) return null;
    const saved=current?.[key];
    if (saved && fieldTime(saved)===value) return saved;
    const instant=Date.parse(value+"+05:30");
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) || !Number.isFinite(instant) ||
        fieldTime(new Date(instant).toISOString()).slice(0,16)!==value) throw new Invalid("Enter a complete IST date and time.");
    return new Date(instant).toISOString();
  }
  const title=text("title",300), slug=text("slug",140), category=text("category");
  const excerpt=text("excerpt",1000), content=text("content",50000);
  const related_event_id=text("related_event_id") || null;
  const external_url=text("external_url",2048) || null;
  const publication_status=text("status");
  if (!title || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Invalid("Enter a title and a slug using lowercase letters, numbers and single hyphens.");
  if (!Object.hasOwn(categories,category) || !["draft","published","scheduled","archived"].includes(publication_status))
    throw new Invalid("Choose a valid category and publication action.");
  if (related_event_id && !eventId.test(related_event_id)) throw new Invalid("Select a listed event.");
  if (category==="results" && !related_event_id) throw new Invalid("Results require a related event.");
  if (external_url && (category==="registrations" || !safeLink(external_url))) throw new Invalid("Use a valid HTTPS link. Registration links come from events only.");
  const release=publication_status==="published" || publication_status==="scheduled";
  if (release && (!excerpt || !content || (category==="registrations" && !related_event_id)))
    throw new Invalid("Publishing requires an excerpt, full content and a linked event for registration notices.");
  const now=Date.now();
  const published_at=publication_status==="scheduled" ? date("published_at") : release ?
    current?.published_at && Date.parse(current.published_at)<=now && ["published","scheduled"].includes(current.publication_status)
      ? current.published_at : new Date(now).toISOString() : null;
  if (publication_status==="scheduled" && (!published_at || Date.parse(published_at)<=now)) throw new Invalid("Choose a future scheduled release.");
  const expires_at=release ? date("expires_at") : null;
  if (expires_at && Date.parse(expires_at)<=Math.max(now,Date.parse(published_at ?? ""))) throw new Invalid("Expiry must follow release and be in the future.");
  const input=form.get("image");
  if (input!==null && !(input instanceof File)) throw new Invalid("Choose a valid image.");
  const file=input && (input.size || input.name) ? input : null;
  if (file && (!file.name || !file.size)) throw new Invalid("Select a non-empty image with a filename.");
  const retained=form.has("remove") ? null : current?.image_path ?? null;
  const image_alt=file || retained ? text("image_alt",500) || null : null;
  if (release && (file || retained) && !image_alt) throw new Invalid("Add alternative text before publishing the image.");
  return {file,retained,values:{title,slug,category,excerpt,content,related_event_id,external_url,image_alt,
    is_pinned:form.has("is_pinned"),is_urgent:form.has("is_urgent"),publication_status,published_at,expires_at}};
}

export async function saveUpdate(id:string|null,version:string|null,action:string,form?:FormData):Promise<Outcome> {
  await requireOrganizer();
  if (id===null ? action!=="save" || version!==null : typeof id!=="string" || !eventId.test(id)) return {message:conflict};
  let uploaded:string|null=null;
  try {
    const db=await createClient(true);
    const lookup=id ? await db.from("announcements").select(updateFields).eq("id",id).maybeSingle<UpdateRow>() : null;
    const current=lookup?.data ?? null;
    if (id && (lookup?.error || !current || current.updated_at!==version)) return {message:conflict};
    const draft={publication_status:"draft",published_at:null,expires_at:null};
    let values:Record<string,unknown>;
    let retired:string|null=null;
    if (action==="save" && form instanceof FormData) {
      const {file,retained,values:fields}=parse(form,current);
      // A schedule edit can mark a manual draft stale without touching its row stamp.
      if (current?.publication_status==="draft" &&
          (fields.publication_status==="published" || fields.publication_status==="scheduled") &&
          (await origins(db)).get(current.id)?.stale && form.get("reviewed_schedule")!=="yes") {
        return {message:"The schedule changed. Check the current schedule, then acknowledge the change before publishing.",review:current.id};
      }
      if (fields.related_event_id) {
        const event=await db.from("events").select("id").eq("id",fields.related_event_id).maybeSingle();
        if (!event.data || event.error) return {message:"Related event unavailable. Refresh the event list."};
      }
      if (file) uploaded=await uploadPoster(db,file,bucket);
      if (uploaded || !retained) retired=current?.image_path ?? null;
      values={...fields,image_path:uploaded ?? retained};
    } else if (!current) return {message:conflict};
    else if (action==="duplicate") {
      const origin=(await origins(db)).get(current.id);
      if (current.image_path) uploaded=await uploadPoster(db,await downloadPoster(db,current.image_path,bucket),bucket);
      values={...draft,slug:"copy-"+randomUUID(),title:("Copy of "+current.title).slice(0,300),
        excerpt:current.excerpt,content:current.content,category:current.category,related_event_id:current.related_event_id,
        related_activity_id:origin?.activity ?? null,external_url:current.external_url,image_path:uploaded,
        image_alt:current.image_alt,is_pinned:false,is_urgent:false};
    } else if (action==="pin") values={is_pinned:!current.is_pinned};
    else if (action==="urgent") values={is_urgent:!current.is_urgent};
    else if (action==="archive") values={...draft,publication_status:"archived"};
    else if (action==="draft") values=draft;
    else return {message:"Unknown action."};
    const write=current && action!=="duplicate"
      ? db.from("announcements").update(values).eq("id",current.id).eq("updated_at",current.updated_at)
      : db.from("announcements").insert(values);
    const result=await write.select("id").maybeSingle<{id:string}>();
    if (result.error || !result.data) {
      const definite=!result.error || (result.status>=400 && result.status<500);
      const warning=uploaded && (!definite || !await retirePoster(db,uploaded,bucket)) ? cleanup : "";
      return {message:(result.error?.code==="23505" ? "Choose a different slug." : result.error ?
        "Save not confirmed. Check permissions and field values before retrying." : conflict)+warning};
    }
    const leftover=retired && !await retirePoster(db,retired,bucket);
    revalidatePath("/manage/dashboard","layout");
    revalidatePath("/updates","layout");
    revalidatePath("/");
    return {saved:result.data.id,message:action==="duplicate"?"Draft copy created.":"Update saved.",cleanup:!!leftover};
  } catch (error) {
    return {message:error instanceof Invalid || error instanceof PosterError ? error.message :
      "Save not confirmed. Check the directory before retrying."+(uploaded ? cleanup : "")};
  }
}
