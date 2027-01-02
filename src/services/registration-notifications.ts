import "server-only";
import {createHmac,randomUUID} from "node:crypto";
import {site} from "@/config/site";
import {requireOrganizer} from "@/lib/auth/authorization";
import {createClient} from "@/lib/supabase/server";
import {object} from "@/lib/google/responses";
import {eventId} from "@/lib/events/management";
import {sendNotice} from "@/lib/email/gmail";
import {invitationLocation} from "@/lib/email/invitation";
import {kinds,statuses,registrationMessage,type Queue} from "@/lib/registration-notifications";
import {registrationTools} from "./registration-tools";

function valid(v:unknown):v is Queue{
  return object(v)&&typeof v.title==="string"&&object(v.counts)&&Number.isSafeInteger(v.total)&&
    Array.isArray(v.rows)&&v.rows.length<=12&&v.rows.every((r:unknown)=>object(r)&&Array.isArray(r.kinds)&&typeof r.status==="string");
}
export async function notices(target:string,page:number,category:string,status:string):Promise<Queue|"denied"|"error">{
  if(!eventId.test(target)||!(await registrationTools())[target]?.notify) return "denied";
  if(!Number.isSafeInteger(page)||page<1||page>999999||(category&&!Object.hasOwn(kinds,category))||
    (status&&!Object.hasOwn(statuses,status))) return "error";
  const {data,error}=await (await createClient()).rpc("notification_workspace",{target,page_no:page,category,delivery:status});
  if(error) return error.code==="42501"?"denied":"error";
  return valid(data)?data:"error";
}

export async function processNext(event:string,retry:string|null){
  const {user}=await requireOrganizer();
  if(typeof event!=="string"||!eventId.test(event)||(retry!==null&&(typeof retry!=="string"||!eventId.test(retry)))||
    !(await registrationTools())[event]?.notify) return "denied";
  const key=process.env.GOOGLE_FORMS_SIGNING_KEY??"";
  const location=invitationLocation();
  if(!/^[0-9a-f]{64}$/.test(key)||!location||location.local&&process.env.NODE_ENV==="production") return "configuration";
  const db=await createClient();
  async function step(operation:string,id:string|null,ticket?:string,result?:string){
    const envelope=JSON.stringify({event,actor:user.id,operation,id,ticket,result,nonce:randomUUID(),expires:Math.floor(Date.now()/1000)+45});
    const signature=createHmac("sha256",key).update("udvab-notice-v1:").update(envelope).digest("hex");
    const {data,error}=await db.rpc("process_registration_notice",{envelope,signature});
    if(error||!object(data)) throw Error("Unavailable");
    return data;
  }
  try{
    const claim=await step(retry?"retry":"claim",retry);
    if(claim.status==="empty"||claim.status==="limited") return claim.status;
    const id=claim.id;
    if(claim.status!=="reserved"||typeof id!=="string"||typeof claim.ticket!=="string") return "error";
    let ticket=claim.ticket;
    const result=await sendNotice(async()=>{
      const v=await step("dispatch",id,ticket);
      if(v.status==="superseded") return null;
      if(v.status!=="dispatch"||typeof v.ticket!=="string"||typeof v.to!=="string"||typeof v.title!=="string"||
        typeof v.reference!=="string"||!eventId.test(v.reference)||typeof v.approval!=="string"||
        typeof v.allocation!=="string"||typeof v.withdrawal!=="string"||!Array.isArray(v.kinds)) throw Error("Invalid dispatch");
      ticket=v.ticket;
      return {address:v.to,message:registrationMessage({title:v.title,reference:v.reference,kinds:v.kinds,approval:v.approval,
        allocation:v.allocation,withdrawal:v.withdrawal},location.link,site.organizer)};
    });
    if(result!=="superseded"){
      const final=await step("finish",id,ticket,result);
      if(final.status!==result) return "error";
    }
    return result;
  }catch{return "error";}
}
