import "server-only";
import {createHmac} from "node:crypto";
import {requireOrganizer} from "@/lib/auth/authorization";
import {createClient} from "@/lib/supabase/server";
import {eventId} from "@/lib/events/management";
import {matchesPreview,validCommand,type Command,type Result} from "@/lib/registration-retention";

export async function retention(event:string,c:Command):Promise<Result>{
 const {role,user}=await requireOrganizer();
 if(role!=="owner")return {error:"Owner access required."};
 if(typeof event!=="string"||!eventId.test(event)||!validCommand(c))return {error:"Check the selection and confirmation."};
 const secret=process.env.GOOGLE_FORMS_SIGNING_KEY??"";
 if(!/^[a-f0-9]{64}$/.test(secret))return {error:"Registration signing is unavailable."};
 const params=c.op==="view"?{page:c.page}:c.op==="policy"?{days:c.days,revision:c.revision}:
   {scope:c.scope,subject:c.subject,reason:c.reason,...(c.op==="confirm"?{token:c.token,ack:c.ack,typed:c.typed}:{})};
 const envelope=JSON.stringify({...params,event,op:c.op,actor:user.id,expires:Math.floor(Date.now()/1000)+45});
 const signature=createHmac("sha256",secret).update("udvab-retention-v1:").update(envelope).digest("hex");
 const {data,error}=await (await createClient()).rpc("registration_retention",{envelope,signature});
 if(error?.code==="42501")return {error:"Sign in again as Owner and create a new preview. Confirmation requires a session less than 10 minutes old."};
 if(error?.code==="40001")return {error:"Review expired, selection blocked or records changed. Refresh and preview again."};
 if(!error&&data&&typeof data==="object"){
   if(c.op==="view"&&Array.isArray(data.rows)&&Array.isArray(data.history)&&data.totals)return {workspace:data};
   if(c.op==="preview"&&matchesPreview(c,data))return {review:data};
   if(c.op==="policy"&&data.status==="saved")return {count:0};
   if(c.op==="confirm"&&data.status==="completed"&&Number.isInteger(data.count))return {count:data.count};
 }
 return {error:"Unable to verify the result. Refresh and check operation history before retrying."};
}
