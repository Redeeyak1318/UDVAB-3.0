export type Member={slot:number;name?:string;email?:string;phone?:string};
export type Answers={fields:Record<string,string[]>;respondent:string|null;members:Member[];deferred:boolean};
export type Pair={peer:string;revision:string;signals:string[];state:string;changed:boolean};
type Activity={transition?:Record<string,[string,string]>|null;when:string;actor:string;organizer:string|null;action:string;fields:string[]|null;reason:string|null;peer:string|null};
export type Detail={
  decision?:Record<string,string>;
  id:string;title:string;kind:"individual"|"team";revision:string;config:string;manage:boolean;locked:boolean;
  requests:boolean;multiple:boolean|null;min:number;max:number;source:string|null;labels:Record<string,string>;
  submitted:string;synced:string|null;received:string;observed:string;updated:string;original:Answers;effective:Answers;
  proposal:Answers|null;key:string|null;issues:string[];proposalIssues:string[];requested:boolean;reasons:string[];
  pairs:Pair[];history:Activity[];
};
export type DirectoryData={title:string;total:number;attention:number;duplicates:number;pending:number;count:number;
  rows:{id:string;kind:string;submitted:string;updated:string;label:string|null;size:number;
    pending:boolean;attention:boolean;incomplete:boolean;matches:string[]}[]};
export const defaults={search:"",review:"",type:"",duplicates:"",pending:"",members:"",sort:"",page:1};
export type Query=typeof defaults;
export const labels:Record<string,string>={
  full_name:"Full name",team_name:"Team name",contact_email:"Contact email",phone:"Phone",
  institution:"Institution",university:"University",department:"Department",course:"Course",
  academic_year:"Academic year",semester:"Semester",student_id:"Student ID",city:"City"
};
export const reasons:Record<string,string>={
  transcription_error:"Correct an entry error",participant_request:"Participant request",
  provider_review:"Reviewed provider changes",shared_contact:"Shared contact confirmed",
  duplicate_submission:"Repeated submission confirmed",new_evidence:"New evidence",insufficient_evidence:"Insufficient evidence"
};
const descriptions:Record<string,string>={
  reference_conflict:"Reconcile a reused payment reference",
  verification_stale:"Payment evidence needs a new review",duplicate_review:"Unresolved contact match",
  identity_ack:"Identity acknowledgement",member_structure:"Check membership structure",
  source_conflict:"Conflicting source timestamps",fee_incomplete:"Missing fee or incompatible fee basis",
  policy_incomplete:"Check registration policy and event settings",
  ...labels,...reasons,respondent:"Google respondent · unverified",payment_reference:"Payment reference · unverified",
  identity_unproven:"Identity unproven",missing_required:"Mandatory information missing",team_size:"Team size outside event limits",
  member_incomplete:"Check member names, slots and emails",review:"Review match",primary:"Linked duplicate",
  duplicate:"Duplicate of another entry",distinct:"Marked distinct",missing_respondent:"No respondent email",
  team_pending:"Member collection deferred",edited_response:"Google response edited",possible_duplicate:"Contact overlap at import",
  collection_deferred:"Member collection deferred",repeated_member_contact:"Repeated member contact",
  mapping_changed:"Mapping changed",outside_window:"Outside registration window",extra:"Additional answer"
};
export function human(key:string) {
  return descriptions[key]??(key.startsWith("custom_")?"Custom answer":key.charAt(0).toUpperCase()+key.slice(1).replaceAll("_"," "));
}
export function flatten(doc:Answers) {
  const values:Record<string,string>={respondent:doc.respondent??"",collection:doc.deferred?"Deferred":"At submission"};
  for (const [key,list] of Object.entries(doc.fields)) values[key]=list.join("\n");
  for (const member of doc.members) for (const key of ["name","email","phone"] as const)
    values["member_"+member.slot+"_"+key]=member[key]??"";
  return values;
}
export function comparison(record:Pick<Detail,"original"|"effective"|"proposal">) {
  const original=flatten(record.original),current=flatten(record.effective),next=record.proposal?flatten(record.proposal):null;
  return Object.keys({...original,...current,...next}).map(key=>{
    const before=current[key]||"",after=next?.[key]||"";
    return {key,original:original[key],before,after,change:!next||before===after?"":!before?"Added":!after?"Removed":"Changed"};
  });
}
export type Entry={name:string;email:string;phone:string};
export type Draft={fields:Record<string,string>;members:Entry[]};
export function draftOf(doc:Answers):Draft {
  return {fields:Object.fromEntries(Object.keys(labels).map(key=>[key,doc.fields[key]?.[0]??""])),
    members:doc.members.map(m=>({name:m.name??"",phone:m.phone??"",email:m.email??""}))};
}
export function differences(base:Draft,draft:Draft) {
  const fields=Object.fromEntries(Object.entries(draft.fields).filter(([k,v])=>v!==base.fields[k]));
  const changed=JSON.stringify(base.members)!==JSON.stringify(draft.members);
  return {dirty:changed||Object.keys(fields).length>0,patch:changed?{fields,members:draft.members}:{fields}};
}
export function normalizePhone(phone:string) {
  const digits=phone.replace(/[^0-9]/g,"");
  return digits.length<7||digits.length>15?"":digits.length===12&&digits.startsWith("91")?digits.slice(2):digits;
}
export function contacts(doc:Answers) {
  return [{email:doc.respondent,phone:doc.fields.phone?.[0]}, {email:doc.fields.contact_email?.[0]},...doc.members].flatMap(m=>{
    const email=m.email?.trim().toLowerCase(),phone=normalizePhone(m.phone??"");
    return [email&&/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)?"email:"+email:"",phone?"phone:"+phone:""].filter(Boolean);
  });
}
export function teamReview(doc:Answers,min:number,max:number) {
  const keys=new Set(contacts({...doc,members:[]}));
  const warnings:string[]=[];
  if (doc.deferred&&!doc.members.length) warnings.push("collection_deferred");
  if (doc.members.length+1<min||doc.members.length+1>max) warnings.push("team_size");
  doc.members.forEach((m,i)=>{
    if (!m.name?.trim()||m.slot!==i+1) warnings.push("member_incomplete");
    for (const token of contacts({members:[m],fields:{},respondent:null,deferred:false})) {
      if (keys.has(token)) warnings.push("repeated_member_contact");
      keys.add(token);
    }
  });
  return [...new Set(warnings)];
}
export type Operation="correct"|"accept"|"reject"|"duplicate"|"distinct"|"reopen";
export type Change={expected:string;operation:Operation;reason:string;payload:Record<string,unknown>};
export function pairAllowed(row:Pick<Detail,"pairs">,pair:Pair,op:Operation) {
  if (op==="reopen") return pair.state!=="review";
  if (pair.state!=="review") return false;
  if (op==="duplicate") return !!pair.signals.length&&!row.pairs.some(p=>p.state==="duplicate"||p.state==="primary");
  return op==="distinct";
}
export function reviewGuard(row:Detail|null,change:Change):"denied"|"invalid"|"conflict"|"ready" {
  if (!row?.manage) return "denied";
  const {operation,payload,expected}=change;
  if (expected!==row.revision||payload.config!==row.config) return "conflict";
  if ((operation==="accept"||operation==="correct")&&row.locked) return "denied";
  if (operation==="accept"||operation==="reject")
    return row.proposal&&row.key&&payload.key===row.key?"ready":"conflict";
  if (operation==="correct") return "ready";
  const pair=row.pairs.find(x=>x.peer===payload.peer);
  if (!pair||pair.peer===row.id||pair.revision!==payload.revision) return "conflict";
  if (!pairAllowed(row,pair,operation)) return "invalid";
  return "ready";
}
