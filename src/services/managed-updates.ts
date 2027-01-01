import "server-only";
import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";
import { effectivePublication, eventId } from "@/lib/events/management";
import type { SourceRow, UpdateRow } from "@/lib/updates";
import { allRows, type EventDB } from "./managed-events";

export const updateFields = "id,slug,title,excerpt,content,category,image_path,image_alt,related_event_id,external_url,is_pinned,is_urgent,publication_status,published_at,expires_at,updated_at";
type Origin = { activity: string | null; automatic: boolean; stale: boolean; source: string | null; version: string | null };

export async function origins(db: EventDB) {
  const {data,error} = await db.rpc("update_origins");
  if (error || !data || typeof data !== "object" || Array.isArray(data)) throw Error("Update history unavailable");
  const result = new Map<string,Origin>();
  for (const [id,value] of Object.entries(data)) {
    if (!value || typeof value !== "object" || !("activity" in value) || !("automatic" in value) ||
        !("source" in value) || !("version" in value) || !("stale" in value)) throw Error("Invalid history");
    const {activity,source,version,stale,automatic} = value;
    if ((activity !== null && typeof activity !== "string") || (source !== null && typeof source !== "string") ||
        (version !== null && typeof version !== "string") || typeof automatic !== "boolean") throw Error("Invalid origin");
    result.set(id,{activity,source,version,automatic,stale:stale === true});
  }
  return result;
}

export async function reviewDraft(db: EventDB, source: string, version: string) {
  try {
    const history = await origins(db);
    for (const [id,item] of history) {
      if (item.source === source && !item.stale && item.version?.replace(/Z$/, "+00:00") === version.replace(/Z$/, "+00:00")) return id;
    }
  } catch { /* A committed schedule save must not be reported as failed. */ }
}

export async function managedUpdates(id?: string) {
  await requireOrganizer();
  if (id !== undefined && !eventId.test(id)) notFound();
  const db = await createClient();
  const sources = (table: "events" | "schedule_activities") => allRows<SourceRow>(offset =>
    db.from(table).select("id,title,publication_status,published_at,expires_at",{count:"exact"})
      .order("id").range(offset,offset+499));
  const [rows,events,activities,history] = await Promise.all([
    allRows<UpdateRow>(offset => db.from("announcements").select(updateFields,{count:"exact"}).order("id").range(offset,offset+499)),
    sources("events"), sources("schedule_activities"), origins(db)
  ]);
  const now = Date.now();
  let next: number | null = null;
  function describe(row: SourceRow) {
    const state = effectivePublication(row,now);
    if (state.nextChange !== null && (next === null || state.nextChange < next)) next = state.nextChange;
    return {id:row.id,title:row.title,status:state.effective};
  }
  const choices = events.map(describe).sort((a,b)=>a.title.localeCompare(b.title));
  const programme = activities.map(describe);
  const items = rows.map(row=>{
    const origin = history.get(row.id);
    const event = choices.find(e=>e.id===row.related_event_id);
    const activity = programme.find(a=>a.id===origin?.activity);
    const blocked = Boolean((row.related_event_id && event?.status!=="published") ||
      (origin?.activity && activity?.status!=="published"));
    const status = describe(row).status;
    return {...row,event,activity,blocked,status,automatic:!!origin?.automatic && status==="draft",
      stale:!!origin?.stale && status==="draft"};
  });
  const item = items.find(row=>row.id===id);
  if (id && !item) notFound();
  return {items, item, choices, now, next};
}
export type ManagedUpdates = Awaited<ReturnType<typeof managedUpdates>>;
