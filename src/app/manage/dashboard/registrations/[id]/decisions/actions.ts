"use server";
import {revalidatePath} from "next/cache";
import {registrations} from "@/components/dashboard/navigation";
import type {Filters,Command} from "@/lib/registration-decisions";
import {decisions,decide} from "@/services/registration-decisions";

export async function fetchPage(id:string,filters:Filters){return decisions(id,filters);}
export async function apply(id:string,filters:Filters,command:Command):ReturnType<typeof decide>{
  const result=await decide(id,filters,command);
  if(typeof result!=="string"&&result.changed) revalidatePath(registrations+"/"+id+"/records","layout");
  return result;
}
