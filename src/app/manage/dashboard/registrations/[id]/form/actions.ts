"use server";

import {revalidatePath} from "next/cache";
import {manageForm} from "@/services/form-mapping";
import type {Command,Result} from "@/lib/google/mapping";

export async function changeForm(command:Command):Promise<Result> {
  const result=await manageForm(command);
  if (result.workspace) {
    revalidatePath("/manage/dashboard","layout");
  }
  return result;
}
