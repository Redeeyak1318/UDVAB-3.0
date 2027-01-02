import "server-only";
import {requireOrganizer} from "@/lib/auth/authorization";
import {eventId} from "@/lib/events/management";
import {createClient} from "@/lib/supabase/server";
import {object} from "@/lib/google/responses";
import {checkAction,type Workspace,type Command,type Filters} from "@/lib/registration-decisions";

type Failure="denied"|"error"|"conflict"|"invalid";
function valid(data:unknown):data is Workspace {
  return object(data)&&typeof data.title==="string"&&typeof data.version==="string"&&object(data.counts)&&
    typeof data.finance==="boolean"&&typeof data.decide==="boolean"&&Array.isArray(data.rows)&&data.rows.length<=10&&
    data.rows.every((r:unknown)=>object(r)&&typeof r.id==="string"&&eventId.test(r.id)&&typeof r.revision==="string"&&Array.isArray(r.blocks));
}
export async function decisions(target:string,options:Filters):Promise<Workspace|Failure>{
  await requireOrganizer();
  if(typeof target!=="string"||!eventId.test(target)||!object(options)||typeof options.search!=="string"||
    options.search.length>100||!Number.isSafeInteger(options.page)||options.page<1||options.page>999999||
    JSON.stringify(options).length>650) return "invalid";
  const {data,error}=await (await createClient()).rpc("decision_workspace",{target,options});
  if(error) return error.code==="42501"?"denied":"error";
  return valid(data)?data:"error";
}
export async function decide(target:string,filters:Filters,c:Command):Promise<Failure|{changed:boolean;moved:number;automatic:boolean}> {
  const w=await decisions(target,filters);
  if(typeof w==="string") return w;
  if(!object(c)||typeof c.operation!=="string"||typeof c.reason!=="string") return "invalid";
  const result=checkAction(w,c);
  if(result!=="ok") return result;
  const {data,error}=await (await createClient()).rpc("apply_decision",{target,subject:c.subject,expected:c.expected,
    version_token:c.version,operation:c.operation,reason:c.reason,ack_identity:c.ack,evidence:c.evidence,resolve_conflict:c.conflict});
  if(error) return error.code==="42501"?"denied":error.code==="40001"?"conflict":error.code==="22023"?"invalid":"error";
  if(!object(data)||typeof data.changed!=="boolean"||typeof data.moved!=="number"||typeof data.automatic!=="boolean") return "error";
  return {changed:data.changed,moved:data.moved,automatic:data.automatic};
}
