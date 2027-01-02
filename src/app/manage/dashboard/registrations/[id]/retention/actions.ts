"use server";
import {revalidatePath} from "next/cache";
import {requireOwner} from "@/services/team";
import {retention} from "@/services/registration-retention";
import type {Command} from "@/lib/registration-retention";

export async function manageRetention(id:string,command:Command){
 await requireOwner();
 const result=await retention(id,command);
 if("count" in result)revalidatePath("/manage/dashboard","layout");
 return result;
}
