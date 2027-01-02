import "server-only";
import {responseQuery} from "@/lib/google/responses";
import { request } from "node:https";
import { editorId, structure } from "@/lib/google/structure";
import type { failures, Structure } from "@/lib/google/mapping";
import { createHash } from "node:crypto";
import { formsClient, FormsFailure, refreshForms, checkIdentity } from "@/lib/google/forms-oauth";
import { requireOwner } from "./team";

type Grant = Awaited<ReturnType<typeof refreshForms>>;
let cached: {key:string; grant:Grant} | undefined;
let pending: {key:string; promise:Promise<Grant>} | undefined;

function credentials() {
  const client = formsClient();
  const refresh = process.env.GOOGLE_FORMS_REFRESH_TOKEN?.trim();
  if (!refresh) throw new FormsFailure("required");
  const key = createHash("sha256").update(JSON.stringify([client.id,client.secret,refresh])).digest("hex");
  return {key,refresh};
}

async function verifiedGrant(force:boolean) {
  const {key,refresh}=credentials();
  if (pending?.key === key) return pending.promise;
  if (!force && cached?.key === key && cached.grant.expires > Date.now()) {
    const grant = cached.grant;
    try {
      if (await checkIdentity(grant.access) !== grant.subject) throw new FormsFailure("identity");
      return grant;
    } catch (error) {
      cached = undefined;
      if (!(error instanceof FormsFailure && error.reason==="expired")) throw error;
    }
  }
  cached = undefined;
  const promise = refreshForms(refresh);
  pending = {key,promise};
  try {
    const grant = await promise;
    if (pending?.promise===promise) cached = {key,grant};
    return grant;
  } finally {
    if (pending?.promise===promise) pending=undefined;
  }
}

export type Connection = "configuration" | "required" | "connected" | "expired" | "unavailable";
export async function formsConnection(force=false):Promise<Connection> {
  await requireOwner();
  try {
    await verifiedGrant(force);
    return "connected";
  } catch (error) {
    if (!(error instanceof FormsFailure)) return "unavailable";
    if (error.reason==="identity" || error.reason==="scopes") return "required";
    return error.reason;
  }
}

type Retrieval = {snapshot:Structure} | {failure:keyof typeof failures};

// Only called after the event workspace RPC has authorized this request.
// The server resolves every delegated ID from an approved connection.
export function fetchStructure(id:string):Promise<Retrieval> {
  return readStructure(id,()=>verifiedGrant(false));
}

// A batch is confined to a single signed claim. Recheck credential generation,
// revocation (cache eviction) and the expiry buffer before each network call.
export function formsBatch(id:string) {
  let checked:typeof cached;
  async function grant() {
    const {key}=credentials();
    if (!checked || checked.key!==key || checked.grant.expires<=Date.now() || cached?.grant!==checked.grant) {
      const current=await verifiedGrant(false);
      if (credentials().key!==key || current.expires<=Date.now()) throw new FormsFailure("expired");
      checked={key,grant:current};
    }
    return checked.grant;
  }
  return {
    structure:()=>readStructure(id,grant),
    responses:(since:string|null,cursor:string|null)=>responsePage(id,since,cursor,grant),
  };
}

async function readStructure(id:string,authorize:()=>Promise<Grant>):Promise<Retrieval> {
  if (editorId(id)!==id) return {failure:"invalid"};
  try {
    const grant=await authorize();
    const keys="questionId,required,textQuestion,choiceQuestion(type,options(value,isOther,goToAction,goToSectionId)),dateQuestion,timeQuestion,fileUploadQuestion(maxFiles),rowQuestion";
    const mask="formId,info(title),responderUri,revisionId,settings(emailCollectionType),publishSettings,"+
      "items(itemId,title,pageBreakItem,questionItem(question("+keys+")),questionGroupItem(questions("+keys+"),grid(columns(type,options(value,isOther)))))";
    return await new Promise<Retrieval>(resolve=>{
      const unavailable=()=>resolve({failure:"unavailable"});
      const req=request("https://forms.googleapis.com/v1/forms/"+id+"?fields="+encodeURIComponent(mask),{
        signal:AbortSignal.timeout(12000),headers:{Authorization:"Bearer "+grant.access}
      },res=>{
        let body="";
        res.setEncoding("utf8");
        res.on("error",unavailable);
        res.on("data",(chunk:string)=>{
          body+=chunk;
          if (body.length>1500000) {resolve({failure:"malformed"});res.destroy();}
        });
        res.on("end",()=>{
          switch (res.statusCode) {
            case 200:
              try {resolve({snapshot:structure(JSON.parse(body),id)});}
              catch {resolve({failure:"malformed"});}
              return;
            case 401: cached=undefined; resolve({failure:"authorization"});return;
            case 403: resolve({failure:/rateLimitExceeded|quotaExceeded|RESOURCE_EXHAUSTED|userRateLimitExceeded/i.test(body)?"quota":"permission"});return;
            case 404: case 410: resolve({failure:"lost"});return;
            case 400: resolve({failure:"invalid"});return;
            case 429: resolve({failure:"quota"});return;
            default: unavailable();
          }
        });
      });
      req.on("error",unavailable);
      req.end();
    });
  } catch(error) {
    return {failure:error instanceof FormsFailure && error.reason!=="unavailable" ? "authorization":"unavailable"};
  }
}

// Signed claim metadata only. Never forward a provider error body or request URL.
async function responsePage(id:string,since:string|null,cursor:string|null,authorize:()=>Promise<Grant>):Promise<
  {value:unknown}|{error:string}
> {
  if (editorId(id)!==id) return {error:"INVALID"};
  try {
    const grant=await authorize();
    const params=responseQuery(since,cursor);
    return await new Promise<{value:unknown}|{error:string}>(resolve=>{
      const fail=()=>resolve({error:"UNAVAILABLE"});
      const req=request("https://forms.googleapis.com/v1/forms/"+id+"/responses?"+params,{
        signal:AbortSignal.timeout(12000),headers:{Authorization:"Bearer "+grant.access}
      },res=>{
        let body="";
        res.setEncoding("utf8");
        res.on("error",fail);
        res.on("data",(chunk:string)=>{
          body+=chunk;
          if (body.length>4000000) {resolve({error:"MALFORMED"});res.destroy();}
        });
        res.on("end",()=>{
          switch (res.statusCode) {
            case 200:
              try {resolve({value:JSON.parse(body)});} catch {resolve({error:"MALFORMED"});}
              return;
            case 401: cached=undefined;resolve({error:"AUTHORIZATION"});return;
            case 403: resolve({error:/rateLimitExceeded|quotaExceeded|RESOURCE_EXHAUSTED/i.test(body)?"QUOTA":"PERMISSION"});return;
            case 404: case 410: resolve({error:"LOST"});return;
            case 400: resolve({error:cursor?"CURSOR":"INVALID"});return;
            case 429: resolve({error:"QUOTA"});return;
            default: fail();
          }
        });
      });
      req.on("error",fail);
      req.end();
    });
  } catch(error) {
    return {error:error instanceof FormsFailure && error.reason!=="unavailable"?"AUTHORIZATION":"UNAVAILABLE"};
  }
}
