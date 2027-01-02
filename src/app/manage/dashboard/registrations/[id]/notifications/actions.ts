"use server";
import {notices,processNext} from "@/services/registration-notifications";
export async function queuePage(id:string,page:number,kind:string,status:string){return notices(id,page,kind,status);}
export async function processMessage(id:string,retry:string|null){return processNext(id,retry);}
