import {registrations} from "@/components/dashboard/navigation";
import {messages} from "@/lib/attendance";
import {displayTime} from "@/lib/events/management";
export const path=(id:string)=>registrations+"/"+id+"/attendance";
export async function send<T>(id:string,body:object):Promise<T&{status?:string;time?:string}>{
 if(!navigator.onLine)throw Error(messages.error);
 const r=await fetch(path(id)+"/api",{method:"POST",cache:"no-store",redirect:"manual",signal:AbortSignal.timeout(20000),
   headers:{"Content-Type":"application/json","X-UDVAB-Entry":"1"},body:JSON.stringify(body)});
 if(r.type==="opaqueredirect"||r.status===403)throw Error(messages.denied);
 if(!r.ok)throw Error(messages.error);
 if(r.headers.get("content-type")?.startsWith("text/csv")){
   const url=URL.createObjectURL(await r.blob());
   const link=document.createElement("a");
   link.href=url;link.download="attendance.csv";link.click();
   setTimeout(()=>URL.revokeObjectURL(url),10000);
   return Response.json({status:'downloaded'}).json();
 }
 return r.json();
}
export function feedback(r:{status?:string;time?:string}){
 return (messages[r.status??""]??messages.error)+(r.time?" · "+displayTime(r.time):"");
}
export function failure(e:unknown){
 return e instanceof Error&&e.message===messages.denied?e.message:messages.error;
}
