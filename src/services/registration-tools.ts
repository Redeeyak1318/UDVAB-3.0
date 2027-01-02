import "server-only";
import {requireOrganizer} from "@/lib/auth/authorization";
import {createClient} from "@/lib/supabase/server";
import {object} from "@/lib/google/responses";
import {eventId} from "@/lib/events/management";
import type {Access} from "@/lib/attendance";
export async function gates(){
  await requireOrganizer();
  const {data,error}=await (await createClient()).rpc("attendance_access");
  const map:Record<string,Access>=Object.create(null);
  if(!error&&object(data))for(const [id,v] of Object.entries(data)){
    if(eventId.test(id)&&object(v)) map[id]={owner:v.owner===true,directory:v.directory===true,download:v.download===true};
  }
  return map;
}
export type Tools={retention?:boolean;attendance?:boolean;records?:boolean;notify:boolean;download:boolean;finance:boolean};
export async function registrationTools(){
  const {role}=await requireOrganizer();
  const {data,error}=await (await createClient()).rpc("registration_tools");
  const result:Record<string,Tools>={};
  for(const id of Object.keys(await gates()))result[id]={attendance:true,notify:false,download:false,finance:false};
  if(!error&&object(data)) for(const [id,v] of Object.entries(data)){
    if(eventId.test(id)&&object(v)) result[id]={...result[id],retention:role==="owner",records:true,notify:v.notify===true,download:v.download===true,finance:v.finance===true};
  }
  return result;
}
