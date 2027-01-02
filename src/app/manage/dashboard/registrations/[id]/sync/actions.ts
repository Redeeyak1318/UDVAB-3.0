"use server";

import {revalidatePath} from "next/cache";
import {runBatch} from "@/services/registration-sync";
import type {SyncMode} from "@/lib/google/sync";

export async function syncBatch(id:string,mode:SyncMode,revision:string,ticket:string|null) {
  try {
    const message=await runBatch(id,mode,revision,ticket);
    revalidatePath("/manage/dashboard","layout");
    return message;
  } catch {
    return "Operation not confirmed. Refresh to check access, the current run and its lease before retrying.";
  }
}
