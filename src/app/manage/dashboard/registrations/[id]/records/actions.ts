"use server";
import {revalidatePath} from "next/cache";
import {registrations} from "@/components/dashboard/navigation";
import type {Query,Change} from "@/lib/registration-records";
import {listRecords,writeRecord} from "@/services/registration-records";

export async function searchRecords(id:string,query:Query) {
  return listRecords(id,query);
}
export async function saveRecord(id:string,subject:string,change:Change):ReturnType<typeof writeRecord> {
  const result=await writeRecord(id,subject,change);
  if (typeof result!=="string") revalidatePath(registrations+"/"+id+"/records","layout");
  return result;
}
