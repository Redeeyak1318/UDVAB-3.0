import "server-only";
import {createHash} from "node:crypto";
import {gates} from "./registration-tools";
import {createClient} from "@/lib/supabase/server";
import {object} from "@/lib/google/responses";
import {eventId,displayTime} from "@/lib/events/management";
import {csvCell} from "@/lib/registration-exports";
import {fields,validPass,permitted} from "@/lib/attendance";

export async function attendance(target:string,input:unknown){
 const invalid={status:"invalid"};
 if(!eventId.test(target)||!object(input)||typeof input.op!=="string")return invalid;
 const {op}=input;
 const access=(await gates())[target];
 if(!permitted(access,op))return {status:"denied"};
 const client=await createClient();
 const list=["list","history","export"].includes(op);
 const columns: string[]=[];
 if(op==="export"){
   if(!Array.isArray(input.columns)||!input.columns.length)return invalid;
   for(const key of input.columns){
     if(typeof key!=="string"||!Object.hasOwn(fields,key)||columns.includes(key))return invalid;
     columns.push(key);
   }
 }
 if(op==="qr"&&!validPass(input.code))return invalid;
 if(!list&&op!=="qr"&&(typeof input.person!=="string"||!eventId.test(input.person)))return invalid;
 if(["manual","qr","exception"].includes(op)&&(typeof input.request!=="string"||!eventId.test(input.request)))return invalid;
 const args=list?{opts:{mode:op,page:input.page,search:input.search,status:input.status,eligible:input.eligible,
   group:input.group,sort:input.sort,columns,snapshot:input.snapshot}}:
 {cmd:{op,request:input.request,person:input.person,occupant:input.occupant,revision:input.revision,pass:input.pass,
   visit:input.visit,reason:input.reason,confirmed:input.confirmed===true,inspected:input.inspected===true,
   digest:op==="qr"&&validPass(input.code)?createHash("sha256").update(input.code).digest("hex"):undefined}};
 const {data,error}=await client.rpc(list?"entry_workspace":"entry_action",{target,...args});
 if(error||!object(data))return {status:error?.code==="42501"?"denied":"error"};
 if(op!=="export"||!Array.isArray(data.rows))return data;
 const labels:Record<string,string>=fields;
 const lines=[columns.map(k=>csvCell(labels[k])).join(",")];
 for(const row of data.rows){
   if(!object(row))return invalid;
   lines.push(columns.map(k=>csvCell(k==="arrival"&&typeof row[k]==="string"?displayTime(row[k]):row[k])).join(","));
 }
 return "\uFEFF"+lines.join("\r\n")+"\r\n";
}
