import "server-only";
import {requireOrganizer} from "@/lib/auth/authorization";
import {eventId} from "@/lib/events/management";
import {object} from "@/lib/google/responses";
import {createClient} from "@/lib/supabase/server";
import {reviewGuard,type Detail,type DirectoryData,type Query,type Change} from "@/lib/registration-records";

export async function recordEvents():Promise<string[]> {
  await requireOrganizer();
  const {data,error}=await (await createClient()).rpc("record_events");
  return !error&&Array.isArray(data)?data.filter((x:unknown):x is string=>typeof x==="string"&&eventId.test(x)):[];
}
function directory(data:unknown):data is DirectoryData {
  return object(data)&&typeof data.title==="string"&&Number.isInteger(data.count)&&Array.isArray(data.rows)&&
    data.rows.every((x:unknown)=>object(x)&&typeof x.id==="string"&&eventId.test(x.id)&&Array.isArray(x.matches));
}
function detail(data:unknown):data is Detail {
  return object(data)&&typeof data.revision==="string"&&typeof data.manage==="boolean"&&typeof data.locked==="boolean"&&
    Array.isArray(data.pairs)&&Array.isArray(data.history)&&Array.isArray(data.issues)&&Array.isArray(data.reasons)&&
    [data.original,data.effective,...(data.proposal?[data.proposal]:[])].every(x=>object(x)&&object(x.fields)&&Array.isArray(x.members));
}
export async function listRecords(target:string,query:Query) {
  await requireOrganizer();
  if (!eventId.test(target)||!object(query)||typeof query.search!=="string"||query.search.length>100||
    !Number.isSafeInteger(query.page)||query.page<1||query.page>999999) return "denied";
  const {search,page,sort,review,type,duplicates,members,pending}=query;
  const options={search,page,sort,review,type,duplicates,members,pending};
  if (JSON.stringify(options).length>600) return "error";
  const {data,error}=await (await createClient()).rpc("record_directory",{target,options});
  if (error) return error.code==="42501"?"denied":"error";
  return directory(data)?data:"error";
}
export async function readRecord(target:string,subject:string):Promise<Detail|"denied"|"error"> {
  await requireOrganizer();
  if (!eventId.test(target)||!eventId.test(subject)) return "denied";
  const {data,error}=await (await createClient()).rpc("record_detail",{target,subject});
  if (error) return error.code==="42501"?"denied":"error";
  if (!data) return "denied";
  return detail(data)&&data.id===subject?data:"error";
}
export async function writeRecord(target:string,subject:string,change:Change):Promise<Detail|"invalid"|"error"|"denied"|"conflict"> {
  const current=await readRecord(target,subject);
  if (typeof current==="string") return current;
  if (!object(change)||!object(change.payload)||JSON.stringify(change).length>131072) return "invalid";
  const guard=reviewGuard(current,change);
  if (guard!=="ready") return guard;
  const {expected,operation,reason,payload}=change;
  const {data,error}=await (await createClient()).rpc("change_record",{target,subject,expected,operation,reason,payload});
  if (error) {
    if (error.code==="42501") return "denied";
    if (error.code==="40001") return "conflict";
    return error.code==="22023"?"invalid":"error";
  }
  if (typeof data!=="string") return "error";
  const updated=await readRecord(target,subject);
  if (typeof updated==="string") return updated;
  return updated.revision===data?updated:"conflict";
}
