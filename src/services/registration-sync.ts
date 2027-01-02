import "server-only";
import {createHmac,randomUUID} from "node:crypto";
import {requireOrganizer} from "@/lib/auth/authorization";
import {eventId} from "@/lib/events/management";
import {createClient} from "@/lib/supabase/server";
import {fingerprint} from "@/lib/google/structure";
import {checkpointReady,object,pagePlan,type Input} from "@/lib/google/responses";
import {recovery,type SyncMode,type SyncView} from "@/lib/google/sync";
import {preflight} from "./form-mapping";
import {formsBatch} from "./google-forms";

export async function syncDirectory():Promise<Record<string,number>|null> {
  await requireOrganizer();
  const db=await createClient();
  const {data,error}=await db.rpc("sync_directory");
  if (error || !object(data)) return null;
  const counts:Record<string,number>={};
  for (const [id,n] of Object.entries(data)) {
    if (!eventId.test(id) || typeof n!=="number" || !Number.isSafeInteger(n)) return null;
    counts[id]=n;
  }
  return counts;
}
function isView(x:unknown):x is SyncView {
  return object(x) && typeof x.title==="string" && typeof x.operate==="boolean" &&
    typeof x.owner==="boolean" && typeof x.preview==="boolean" && typeof x.ready==="boolean" &&
    Number.isInteger(x.total) && Number.isInteger(x.review) &&
    (x.preview ? Array.isArray(x.records) && x.records.length<=10 : x.records===null) &&
    (x.operate ? Array.isArray(x.history) && (x.control===null ||
      (object(x.control) && typeof x.control.connection==="string" && typeof x.control.revision==="string"))
      : x.history===null && x.control===null);
}
export async function syncView(id:string,page=1) {
  await requireOrganizer();
  if (!eventId.test(id)) return null;
  const db=await createClient();
  const {data,error}=await db.rpc("sync_workspace",{target:id,page_no:page});
  if (error?.code==="42501") return null;
  const value:unknown=data;
  if (error || !isView(value)) throw Error("Registration summary unavailable");
  return value;
}

type Claim=Input & {form:string;url:string;hash:string;run:string;ticket:string;page:number;
  since:string|null;cursor:string|null};
function claim(x:unknown):x is Claim {
  return object(x) && typeof x.form==="string" && typeof x.url==="string" &&
    typeof x.run==="string" && typeof x.ticket==="string" && typeof x.hash==="string" &&
    Number.isInteger(x.page) && Number.isInteger(x.version) && object(x.mapping) &&
    Array.isArray(x.mapping.fields) && object(x.context) && object(x.snapshot) &&
    x.snapshot.id===x.form && Array.isArray(x.snapshot.questions) &&
    (x.since===null || typeof x.since==="string") && (x.cursor===null || typeof x.cursor==="string");
}
async function checkSource(job:Claim,google:ReturnType<typeof formsBatch>) {
  const live=await google.structure();
  if ("failure" in live) return live.failure.toUpperCase();
  const checked=preflight(live.snapshot,job,job.mapping);
  return checked.errors.length || !checked.publicMatch || checked.fingerprint!==job.hash ||
    fingerprint(job.snapshot)!==job.hash ? "STRUCTURE":null;
}
const stale="Run or permissions changed. Refresh before retrying.";
export async function runBatch(id:string,mode:SyncMode,revision:string,ticket:string|null) {
  const {user}=await requireOrganizer();
  if (typeof id!=="string" || !eventId.test(id) || !["manual","backfill","resume"].includes(mode)) return stale;
  const view=await syncView(id);
  const ctl=view?.control;
  if (!view?.operate || !view.ready || !ctl || ctl.leased || ctl.revision!==revision || ctl.ticket!==ticket ||
    (mode==="manual" && (!view.last || ctl.resume)) || (mode==="resume" && !ctl.resume) ||
    (!view.owner && (mode==="backfill" || (mode==="resume" && ctl.kind==="backfill")))) return stale;
  const key=process.env.GOOGLE_FORMS_SIGNING_KEY??"";
  if (!key || !/^[0-9a-f]{64}$/.test(key)) return "Ask the Owner to check the signing configuration.";
  const db=await createClient();
  const base={event:id,actor:user.id,connection:ctl.connection,version:ctl.version,
    revision,run:mode==="resume"?ctl.run:randomUUID()};
  async function send(operation:string,body:Record<string,unknown>):Promise<unknown> {
    const envelope=JSON.stringify({...base,operation,...body,expires:Math.floor(Date.now()/1000)+60});
    const signature=createHmac("sha256",key).update("udvab-sync-v1:").update(envelope).digest("hex");
    const {data,error}=await db.rpc("apply_registration_sync",{envelope,signature});
    if (error) throw Error("Sync request refused");
    return data;
  }
  const job=await send(mode,{ticket});
  if (!claim(job) || job.run!==base.run || job.version!==ctl.version) return stale;
  const batch={ticket:job.ticket,page:job.page};
  const google=formsBatch(job.form);
  async function fail(error:string) {
    await send("fail",{...batch,error});
    return recovery[error]??stale;
  }
  try {
    const problem=await checkSource(job,google);
    if (problem) return await fail(problem);
    const guard=await send("verify",batch);
    if (!object(guard) || guard.valid!==true) return stale;
    const page=await google.responses(job.since,job.cursor);
    if ("error" in page) return await fail(page.error);
    const plan=pagePlan(page.value,job.cursor,job);
    if (!plan) return await fail("MALFORMED");
    const changed=await checkSource(job,google);
    if (changed) return await fail(changed);
    const result=await send("commit",{...batch,rows:plan.rows,next:plan.next,failed:plan.failed});
    if (!object(result)) return stale;
    if (typeof result.error==="string") return recovery[result.error]??stale;
    if (checkpointReady(plan,result)) return "Scan completed. Review imported submissions separately.";
    return result.outcome==="running"?"Page saved. Continue to retrieve the next page.":stale;
  } catch {
    return fail("STORAGE");
  }
}
