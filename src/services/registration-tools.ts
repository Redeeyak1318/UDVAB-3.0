import "server-only";
import {requireOrganizer} from "@/lib/auth/authorization";
import {createClient} from "@/lib/supabase/server";
import {object} from "@/lib/google/responses";
import {eventId} from "@/lib/events/management";
export type Tools={notify:boolean;download:boolean;finance:boolean};
export async function registrationTools(){
  await requireOrganizer();
  const {data,error}=await (await createClient()).rpc("registration_tools");
  const result:Record<string,Tools>={};
  if(!error&&object(data)) for(const [id,v] of Object.entries(data)){
    if(eventId.test(id)&&object(v)) result[id]={notify:v.notify===true,download:v.download===true,finance:v.finance===true};
  }
  return result;
}
