import { createHash } from "node:crypto";
import type { Context, Mapping, Structure } from "./mapping";

export const pageSize=20;
export type Values=Record<string,string[]>;
export type Member={slot:number;name?:string;email?:string;phone?:string};
export type Input={mapping:Mapping;context:Context;snapshot:Structure;version:number;
  opens:string|null;deadline:string|null;ends:string|null};
export function object(x:unknown):x is Record<string,unknown> {
  return !!x && typeof x==="object" && !Array.isArray(x);
}
export function digest(x:unknown) {
  return createHash("sha256").update(JSON.stringify(x)).digest("hex");
}
// Google's generated timestamps are UTC. Pad fractions before comparing or storing.
export function instant(value:unknown) {
  if (typeof value!=="string") return null;
  const match=/^([1-9]\d{3}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,9}))?Z$/.exec(value);
  if (!match || !Number.isFinite(Date.parse(value)) ||
      new Date(value).toISOString().slice(0,19)!==match[1]) return null;
  return match[1]+"."+(match[2]??"").padEnd(9,"0")+"Z";
}
function clean(v:unknown) {
  if (typeof v!=="string" || v.length>4096 || Array.from(v).some(ch=>ch.charCodeAt(0)<32 && !"\t\r\n".includes(ch))
     || Buffer.from(v).toString()!==v) return null;
  return v.normalize("NFC").trim().replace(/\s+/gu," ");
}
function email(v:unknown) {
  const value=clean(v)?.toLowerCase();
  return value && value.length<=254 && /^[^\s@]+@[^\s@]+$/.test(value) ? value:null;
}

function usableId(id:unknown):id is string {
  return typeof id==="string" && !!id && id.length<=512 && clean(id)===id;
}

// Sort provider object keys so a retry with a different key order has the same
// opaque failure key. Never persist malformed content or synthesize a response ID.
function canonical(value:unknown):unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (object(value)) return Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])]));
  return value;
}
function anonymousKey(value:unknown) {
  const body=object(value)?Object.fromEntries(Object.entries(value).filter(([key])=>key!=="responseId")):value;
  return digest(["missing-id",canonical(body)]);
}
function failureKey(item:unknown) {
  return object(item) && usableId(item.responseId)
    ? {key:digest(["provider",item.responseId]),reason:"TIMESTAMP"}
    : {key:anonymousKey(item),reason:"NO_ID"};
}

export function normalizeResponse(raw:unknown,config:Input) {
  if (!object(raw)) return null;
  const id=raw.responseId;
  const created=instant(raw.createTime),updated=instant(raw.lastSubmittedTime);
  if (!usableId(id) ||
      !created || !updated || updated<created) return null;
  const {context:c,mapping,snapshot}=config;
  const reasons=new Set<string>();
  const fields:Values={};
  const respondent=email(raw.respondentEmail);
  // UserInfo verifies the service account only. Forms supplies no per-response verification history.
  reasons.add(respondent?"identity_unproven":"missing_respondent");
  if ((config.opens && Date.parse(created)<Date.parse(config.opens)) ||
      (config.deadline && Date.parse(created)>=Date.parse(config.deadline)) ||
      (config.ends && Date.parse(created)>=Date.parse(config.ends))) reasons.add("outside_window");
  const answers:Record<string,unknown>=object(raw.answers)?raw.answers:{};
  if (raw.answers!==undefined && !object(raw.answers)) reasons.add("invalid_answers");
  const questions=new Map(snapshot.questions.map(q=>[q.id,q]));
  const entries=new Map<number,Member>();
  let budget=48000;
  for (const {id:key,field,required} of [...mapping.fields].sort((a,b)=>a.id<b.id?-1:1)) {
    if (!field || field==="ignore") continue;
    const q=questions.get(key);
    const answer=Object.hasOwn(answers,key)?answers[key]:undefined;
    const values:string[]=[];
    if (answer!==undefined) {
      if (!q || !object(answer) || (answer.questionId!==undefined && answer.questionId!==key) ||
        "fileUploadAnswers" in answer || !object(answer.textAnswers) || !Array.isArray(answer.textAnswers.answers) ||
        answer.textAnswers.answers.length>100 || (q.kind!=="checkbox" && answer.textAnswers.answers.length>1)) {
        reasons.add("unsupported_answer");
      } else {
        for (const a of answer.textAnswers.answers) {
          const text=object(a)?clean(a.value):null;
          if (text===null || (budget-=Buffer.byteLength(text))<0) {reasons.add("invalid_value");continue;}
          if (!text) continue;
          if (q.options.length && !q.options.some(o=>clean(o)===text)) reasons.add("choice_changed");
          values.push(text);
        }
      }
    }
    if (!values.length) {
      if (required || q?.required || field==="full_name" || field==="team_name") reasons.add("missing_required");
      continue;
    }
    const slot=/^member_(\d+)_(name|phone|email)$/.exec(field);
    if (slot) {
      const n=Number(slot[1]);
      const member:Member=entries.get(n)??{slot:n};
      if (slot[2]==="email") {
        member.email=values[0].toLowerCase();
        if (!email(member.email)) reasons.add("member_email_invalid");
      } else if (slot[2]==="phone") member.phone=values[0];
      else member.name=values[0];
      entries.set(n,member);
    } else fields[field]=values.sort();
  }
  const members=[...entries.values()].sort((a,b)=>a.slot-b.slot);
  const contacts=new Set<string>();
  if (respondent) contacts.add(respondent);
  const team=c.format==="Team";
  if (!fields.full_name || (team && !fields.team_name)) reasons.add("missing_required");
  const deferred=team && mapping.members==="later";
  if (team && !deferred) {
    if (members.length+1<(c.min??1) || members.length+1>(c.max??1)) reasons.add("team_size");
    for (const [i,m] of members.entries()) {
      if (!m.name || m.slot!==i+1 || m.slot>=(c.max??1)) reasons.add("member_incomplete");
      if (m.email && email(m.email)) {
        if (contacts.has(m.email)) reasons.add(m.email===respondent?"leader_repeated":"member_repeated");
        contacts.add(m.email);
      }
    }
  }
  const data={respondent,fields,members,deferred,identity:respondent?"review":"unverified"};
  const hash=digest(data);
  return {id,created,updated,hash,data,repairKey:digest(["provider",id]),anonymousKey:anonymousKey(raw),contacts:[...contacts],reasons:[...reasons],
    observation:digest([id,updated,hash]),entry:team?"team":"individual"};
}
export type Imported=NonNullable<ReturnType<typeof normalizeResponse>>;
export type Stored={updated:string;hash:string;version:number;anonymized:boolean};
// Also enforced under row lock in 012. Never send a client classification to SQL.
export function classify(prior:Stored|null,next:Imported,version:number) {
  if (!prior) return "new";
  if (prior.anonymized) return "protected";
  if (next.updated<prior.updated) return "older";
  if (prior.version!==version) return "mapping_review";
  if (next.hash===prior.hash) return "unchanged";
  return next.updated===prior.updated?"conflict":"edited";
}

export function responseQuery(since:string|null,cursor:string|null) {
  const query=new URLSearchParams({
    pageSize:String(pageSize),
    fields:"nextPageToken,responses(responseId,createTime,lastSubmittedTime,respondentEmail,answers)"
  });
  if (since) query.set("filter","timestamp >= "+since);
  if (cursor) query.set("pageToken",cursor);
  return query;
}

export function parsePage(value:unknown,previous:string|null) {
  if (!object(value) || Object.keys(value).some(k=>k!=="responses" && k!=="nextPageToken")) return null;
  const records:unknown=value.responses===undefined?[]:value.responses;
  const next=value.nextPageToken===undefined?"":value.nextPageToken;
  if (!Array.isArray(records) || records.length>pageSize || typeof next!=="string" ||
      next.length>8192 || next.includes("\0") || (next && next===previous)) return null;
  const items:unknown[]=records;
  return {records:items,next:next||null};
}
export function checkpointReady(page:{complete:boolean},receipt:Record<string,unknown>) {
  return page.complete && receipt.outcome==="success" && receipt.unresolved===0;
}

export function pagePlan(raw:unknown,previous:string|null,config:Input) {
  const page=parsePage(raw,previous);
  if (!page) return null;
  const rows:Imported[]=[];
  const failures=new Map<string,ReturnType<typeof failureKey>>();
  for (const item of page.records) {
    const row=normalizeResponse(item,config);
    if (row) rows.push(row);
    else {
      const failure=failureKey(item);
      failures.set(failure.key,failure);
    }
  }
  // Only SQL can declare success after checking prior pages and unresolved retries.
  return {rows,failed:[...failures.values()],invalid:failures.size,next:page.next,
    complete:failures.size===0 && page.next===null};
}
