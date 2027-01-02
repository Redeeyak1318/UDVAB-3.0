import "server-only";
import {createClient} from "@/lib/supabase/server";
import {object} from "@/lib/google/responses";
import {eventId} from "@/lib/events/management";
import {csv,validOptions,type Preview} from "@/lib/registration-exports";
import {registrationTools} from "./registration-tools";

type Result=Preview|{body:string;name:string}|"denied"|"limited"|"changed"|"invalid"|"error";
export async function exportRecords(target:string,options:unknown,confirmation:string|null):Promise<Result>{
  if(!eventId.test(target)) return "denied";
  const rights=(await registrationTools())[target];
  if(!rights?.download) return "denied";
  if(!validOptions(options,rights.finance)||confirmation!==null&&!/^[a-f0-9]{64}$/.test(confirmation)) return "invalid";
  const {data,error}=await (await createClient()).rpc("registration_export",{target,options,confirmation});
  if(error) return error.code==="42501"?"denied":error.code==="40001"?"changed":"error";
  if(!object(data)) return "error";
  if(data.limited===true) return "limited";
  if(confirmation===null){
    if(typeof data.token!=="string"||typeof data.count!=="number"||typeof data.registrations!=="number") return "error";
    return {token:data.token,count:data.count,registrations:data.registrations};
  }
  if(!Array.isArray(data.rows)||data.rows.length>2000||!data.rows.every(object)) return "error";
  return {name:"udvab-"+options.mode+"-"+target+".csv",body:csv(options.columns,data.rows)};
}
