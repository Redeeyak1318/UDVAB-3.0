import "server-only";
import {createHmac} from "node:crypto";
import {requireOrganizer} from "@/lib/auth/authorization";
import {createClient} from "@/lib/supabase/server";
import {eventId} from "@/lib/events/management";
import {editorId,fingerprint} from "@/lib/google/structure";
import {contextChanged,failures,parseMapping,validate,type Workspace,type Command,type Result,type Source,type Structure} from "@/lib/google/mapping";
import {fetchStructure} from "./google-forms";

export async function formDirectory():Promise<Record<string,string>|null> {
  await requireOrganizer();
  const db=await createClient();
  const {data,error}=await db.rpc("form_directory");
  if (error || !data || typeof data!=="object" || Array.isArray(data) ||
      !Object.entries(data).every(([k,v])=>eventId.test(k) && typeof v==="string")) return null;
  const entries:Record<string,string>={};
  for (const [id,label] of Object.entries(data)) if (typeof label==="string") entries[id]=label;
  return entries;
}
function workspace(value:unknown,id:string):value is Workspace {
  return !!value && typeof value==="object" && "id" in value && value.id===id &&
    "owner" in value && typeof value.owner==="boolean" && "revision" in value && typeof value.revision==="string" &&
    "context" in value && !!value.context && "forms" in value && Array.isArray(value.forms) &&
    value.forms.every(f=>f && eventId.test(f.id) && editorId(f.formId)===f.formId &&
      f.snapshot?.id===f.formId && Array.isArray(f.snapshot.questions) && Array.isArray(f.versions));
}
export async function readForms(id:string) {
  await requireOrganizer();
  if (!eventId.test(id)) return null;
  const db=await createClient();
  const {data,error}=await db.rpc("form_workspace",{target:id});
  if (error?.code==="42501") return null;
  if (error || !workspace(data,id)) throw Error("Form workspace unavailable");
  return data;
}

const conflict="Configuration changed. Keep your edits here and open a fresh copy in another tab to compare.";
function receipt(value:unknown):value is {id:string;revision:string} {
  return !!value && typeof value==="object" && "id" in value && typeof value.id==="string" &&
    eventId.test(value.id) && "revision" in value && typeof value.revision==="string" &&
    /^[0-9a-f]{32}$/.test(value.revision);
}
const denied="Form access unavailable. Check your event assignment and permissions.";
// Future synchronization must repeat this check and compare the confirmed context,
// public URI and fingerprint under the revision lock before processing any data.
export function preflight(snapshot:Structure,w:Pick<Workspace,"context"|"url">,mapping:NonNullable<Source["draft"]>) {
  const {errors,warnings}=validate(snapshot,w.context,mapping);
  return {errors,warnings,publicMatch:snapshot.uri===w.url,fingerprint:fingerprint(snapshot)};
}

// Never trust stored readiness for a future run. This reads structure only.
export async function checkConfirmedStructure(event:string) {
  const current=await readForms(event);
  const source=current?.forms.find(x=>x.active);
  const version=source?.versions[0];
  if (!current || !source || !version || source.review || source.failure ||
      contextChanged(version.context,current.context)) return false;
  const live=await fetchStructure(source.formId);
  if ("failure" in live) return false;
  const result=preflight(live.snapshot,current,version.mapping);
  return result.publicMatch && !result.errors.length && result.fingerprint===source.fingerprint &&
    result.fingerprint===fingerprint(version.snapshot) && (await readForms(event))?.revision===current.revision;
}

export async function manageForm(cmd:Command):Promise<Result> {
  const actor=await requireOrganizer();
  if (!cmd || typeof cmd.event!=="string" || !eventId.test(cmd.event) ||
      !["inspect","approve","refresh","confirm","draft","archive","activate"].includes(cmd.op)) return {message:denied};
  const w=await readForms(cmd.event);
  if (!w || (!w.owner && !["refresh","draft","confirm"].includes(cmd.op))) return {message:denied};
  if (w.revision!==cmd.revision) return {message:conflict,conflict:true};
  const workspaceId=w.id;
  const connecting=cmd.op==="inspect" || cmd.op==="approve";
  if (!connecting && cmd.input!==undefined) return {message:denied};
  const existing=w.forms.find(f=>f.id===cmd.connection && !f.archived);
  const id=connecting ? (typeof cmd.input==="string" && cmd.input.length<1024 ? editorId(cmd.input):null) : existing?.formId;
  if (!id) return {message:connecting?"Paste the Google Forms editor URL ending in /edit or the editor ID. Responder and short links cannot be inspected.":denied};
  const source=connecting ? w.forms.find(f=>f.formId===id) : existing;
  if (connecting && source && !source.archived) return {message:"Already connected. Select the existing form to refresh it."};
  const key=process.env.GOOGLE_FORMS_SIGNING_KEY;
  if (cmd.op!=="inspect" && (!key || !/^[0-9a-f]{64}$/.test(key))) return {message:"Ask the Owner to configure the mapping signing key."};
  const base={actor:actor.user.id,event:w.id,revision:w.revision,source:id};
  async function persist(payload:Record<string,unknown>,message:string,saved=true):Promise<Result> {
    if (!key) return {message:denied};
    const db=await createClient();
    const envelope=JSON.stringify({...base,...payload,expires:Math.floor(Date.now()/1000)+60});
    const signature=createHmac("sha256",key).update(envelope).digest("hex");
    const {data,error}=await db.rpc("apply_form_change",{envelope,signature});
    if (error?.code==="40001") return {message:conflict,conflict:true};
    if (error?.code==="23505") return {message:"This form is already assigned. Use the original connection."};
    if (error || !receipt(data)) return {message:"Save not confirmed. Check access, signing configuration and revision before retrying."};
    const updated=await readForms(workspaceId);
    if (!updated) return {message:denied};
    if (updated.revision!==data.revision) {
      return {message:"Your operation committed, then another change occurred. "+conflict,conflict:true};
    }
    return {message,workspace:updated,selected:data.id,saved};
  }
  if (cmd.op==="archive") return persist({op:"archive"},"Archived. Public registration settings are unchanged.");
  const mapping=source && cmd.mapping ? parseMapping(cmd.mapping,source.snapshot,w.context) : null;
  const confirming=cmd.op==="activate" || cmd.op==="confirm";
  if (cmd.op==="draft" || confirming) {
    if (!mapping || !source) return {message:"Review obsolete or invalid field selections."};
    if (cmd.op==="draft") return persist({op:"draft",mapping},"Draft saved separately from the confirmed mapping.");
  }
  const live=await fetchStructure(id);
  if ("failure" in live) {
    const message=failures[live.failure];
    return connecting ? {message}:persist({op:"failure",failure:live.failure},message,false);
  }
  const snapshot=live.snapshot;
  const hash=fingerprint(snapshot);
  if (connecting && (cmd.op==="inspect" || hash!==cmd.fingerprint)) {
    const current=await readForms(w.id);
    if (!current?.owner || current.revision!==w.revision) return {message:conflict,conflict:true};
    return {message:cmd.op==="inspect"?"Review the form before approval.":"The form changed. Review the new structure.",preview:snapshot,fingerprint:hash};
  }
  const material=source?.fingerprint!==hash;
  const review=preflight(snapshot,w,mapping??source?.versions[0]?.mapping??{members:"later",fields:[]});
  const meta={snapshot,fingerprint:hash,material,validation:{errors:review.errors,warnings:review.warnings}};
  if (connecting) return persist({...meta,op:"approve"},source?"Historical source restored for review.":"Form approved. Configure the mapping.");
  if (!source) return {message:denied};
  if (confirming && !material && mapping) {
    const replace=cmd.replace===true;
    let block=review.errors[0];
    if (!review.publicMatch && (cmd.op==="activate" || source.active)) {
      if (cmd.op!=="activate" || !replace) block="Owner confirmation of the official public URL is required.";
      if (w.automaticRisk) block="Choose a closed registration override before adding a URL to an automatic window.";
    }
    if (!block) return persist({...meta,op:cmd.op,mapping,replace},
      cmd.op==="activate"?"Activated and version saved.":"Mapping confirmed. Public link unchanged.");
    return persist({...meta,op:"refresh"},block,false);
  }
  return persist({...meta,op:"refresh"},material?"Structure changed. Review the differences before confirming.":"Form checked.",false);
}
