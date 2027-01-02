export type Question = {
  id:string; title:string; kind:string; required:boolean; options:string[];
  section:string; group:string;
};
export type Structure = {
  id:string; title:string; uri:string; revision:string|null; email:string;
  published:boolean|null; accepting:boolean|null; branching:boolean; questions:Question[];
};
export type Context = {
  format:string|null; min:number|null; max:number|null; policy:string|null;
  compatible:boolean; fee:number|null; basis:string|null;
};
export type Selection = {id:string; field:string; required:boolean};
export type Mapping = {members:"now"|"later"; fields:Selection[]};
export type Validation = {errors:string[]; warnings:string[]};
export type Version = {number:number; date:string; mapping:Mapping; snapshot:Structure; context:Context};
export type Source = {
  id:string; formId:string; active:boolean; archived:string|null; snapshot:Structure;
  draft:Mapping|null; validation:Validation; fingerprint:string; review:boolean;
  checked:string; attempted:string; failure:keyof typeof failures|null; context:Context|null; versions:Version[];
};
export type Workspace = {
  id:string; title:string; owner:boolean; policyAccess:boolean; url:string|null;
  context:Context; revision:string; automaticRisk:boolean; forms:Source[];
};
export type Operation = "inspect"|"approve"|"refresh"|"draft"|"confirm"|"activate"|"archive";
export type Command = {
  event:string; revision:string; op:Operation; connection?:string; input?:string;
  fingerprint?:string; mapping?:Mapping; replace?:boolean;
};
export type Result = {message:string; conflict?:boolean; preview?:Structure; fingerprint?:string; workspace?:Workspace; selected?:string; saved?:boolean};

const labels = {
  full_name:"Full name",phone:"Phone",institution:"Institution",university:"University",
  department:"Department",course:"Course",academic_year:"Academic year",semester:"Semester",
  student_id:"Student ID",city:"City",payment_reference:"Payment reference (unverified)",
  extra:"Additional information",
};
const aliases:Record<string,string> = {
  "full name":"full_name","your name":"full_name","participant name":"full_name",
  "name of participant":"full_name","participant full name":"full_name",
  "mobile number":"phone","phone number":"phone","contact number":"phone","whatsapp number":"phone",
  phone:"phone",mobile:"phone",college:"institution",institution:"institution","college name":"institution",
  university:"university",branch:"department",department:"department","department name":"department",
  course:"course","academic year":"academic_year",semester:"semester","student id":"student_id",
  city:"city","team name":"team_name","payment reference":"payment_reference",
  "transaction id":"payment_reference","team leader name":"full_name","leader full name":"full_name",
  "team leader full name":"full_name","leader name":"full_name",
};
export function normalize(s:string) {
  return s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
}
export function supported(q:Question) {
  return ["short","paragraph","radio","dropdown","checkbox","date","time","date and time","duration"].includes(q.kind);
}
export function compatible(q:Question,field:string) {
  if (!supported(q)) return false;
  if (field.startsWith("custom_") || field==="extra") return true;
  if (["institution","department","university","course","academic_year","semester","city"].includes(field))
    return ["short","dropdown","radio"].includes(q.kind);
  return q.kind==="short";
}
export function registry(c:Context,members:Mapping["members"]) {
  const entries = new Map<string,string>(Object.entries(labels));
  if (c.format==="Team" || c.format==="Individual or team") {
    entries.set("full_name","Leader full name");
    entries.set("team_name","Team name");
    // Google Forms limits the number of items. Never allocate from an unchecked event integer.
    if (members==="now") for (let n=1;n<Math.min(c.max??0,1001);n++) {
      entries.set("member_"+n+"_name","Member "+n+" · name");
      entries.set("member_"+n+"_email","Member "+n+" · email (unverified)");
      entries.set("member_"+n+"_phone","Member "+n+" · phone");
    }
  }
  return entries;
}
export function mandatory(c:Context,members:Mapping["members"],field:string) {
  const slot=/^member_(\d+)_name$/.exec(field);
  return field==="full_name" || field==="team_name" ||
    (members==="now" && !!slot && Number(slot[1])<(c.min??0));
}
export function customKey(q:Question) {
  return "custom_"+Array.from(q.id,x=>x.charCodeAt(0).toString(16).padStart(2,"0")).join("");
}
export function suggest(q:Question,fields:Map<string,string>) {
  const title=normalize(q.title);
  if (!fields.has("team_name") && /leader/.test(title)) return "";
  const match=/^(?:team )?member (\d+) (?:full )?(name|email|phone|mobile|phone number|mobile number)$/.exec(title);
  const field=match ? "member_"+match[1]+"_"+(match[2]==="name" || match[2]==="email" ? match[2] : "phone")
    : Object.hasOwn(aliases,title) ? aliases[title] : "";
  return fields.has(field) && compatible(q,field) ? field : "";
}
export function initialMapping(source:Source):Mapping {
  const saved=source.draft ?? source.versions[0]?.mapping;
  return {members:saved?.members??"later",fields:source.snapshot.questions.map(q=>
    saved?.fields.find(x=>x.id===q.id) ?? {id:q.id,field:"",required:false})};
}
// Preview the changes first. Only the editor applies them after consent.
export function reconcileMembers(m:Mapping,c:Context,mode=m.members) {
  const members=c.format==="Team" ? mode : "later";
  const allowed=registry(c,members);
  const removed:string[]=[];
  const fields=m.fields.map(x=>{
    if ((x.field==="team_name" || x.field.startsWith("member_")) && !allowed.has(x.field)) {
      removed.push(x.field);
      return {id:x.id,field:"",required:false};
    }
    return x;
  });
  return {mapping:{members,fields},removed};
}

export function parseMapping(input:unknown,s:Structure,c:Context):Mapping|null {
  if (!input || typeof input!=="object" || !("members" in input) ||
    (input.members!=="now" && input.members!=="later") || !("fields" in input) ||
    !Array.isArray(input.fields) || input.fields.length!==s.questions.length) return null;
  const fields:Selection[]=[];
  const choices=registry(c,input.members);
  for (const [i,q] of s.questions.entries()) {
    const x:unknown=input.fields[i];
    if (!x || typeof x!=="object" || !("id" in x) || x.id!==q.id || !("field" in x) ||
      typeof x.field!=="string" || !("required" in x) || typeof x.required!=="boolean") return null;
    if (x.field && x.field!=="ignore" && !choices.has(x.field) &&
      (x.field!==customKey(q) || x.field.length>80)) return null;
    fields.push({id:q.id,field:x.field,required:x.field!=="" && x.field!=="ignore" &&
      (x.required || mandatory(c,input.members,x.field))});
  }
  return {members:c.format==="Team"?input.members:"later",fields};
}
export function validate(s:Structure,c:Context,m:Mapping) {
  const errors:string[]=[],warnings:string[]=[],issues=new Map<string,string>();
  if (s.email!=="VERIFIED") errors.push("Google Forms → Settings → Responses → Collect email addresses → Verified.");
  if (!c.compatible) errors.push("Save a compatible registration policy with confirmed payment settings.");
  if (!c.format) errors.push("Set the participation format.");
  if (c.format==="Individual or team") errors.push("Mixed entry requires a verified conditional path. Choose a single format before activation.");
  if (s.branching) errors.push("Remove answer-based section jumps. Required questions could be skipped.");
  if (s.published===false) errors.push("Publish the form before confirmation.");
  if (s.accepting===false) warnings.push("Google is not accepting responses.");
  if (s.published===null || s.accepting===null) warnings.push("Verify responder access manually. Google omitted publication or acceptance information.");
  if (c.format==="Team") {
    if (!c.min || !c.max || c.min>c.max || c.max<2) errors.push("Set valid minimum and maximum team sizes including the leader.");
    if (m.members==="later") warnings.push("Member confirmation is deferred. Invitations are not available yet.");
    else if ((c.max??0)>1001) errors.push("Too many member slots for a single form. Collect members later.");
  }
  const choices=registry(c,m.members);
  const seen=new Map<string,string>();
  const answers=new Map(m.fields.map(x=>[x.id,x]));
  for (const q of s.questions) {
    const x=answers.get(q.id);
    if (!x?.field) {issues.set(q.id,"Map or explicitly ignore this question.");continue;}
    if (x.field==="ignore") continue;
    const prior=seen.get(x.field);
    if (prior) {issues.set(prior,"Duplicate field.");issues.set(q.id,"Duplicate field.");}
    seen.set(x.field,q.id);
    if ((!choices.has(x.field) && x.field!==customKey(q)) || !compatible(q,x.field))
      issues.set(q.id,"Choose a compatible field.");
    if ((x.required || mandatory(c,m.members,x.field)) && !q.required)
      issues.set(q.id,"Make this question required in Google Forms.");
    const slot=/^member_(\d+)_/.exec(x.field);
    if (slot) {
      const n=Number(slot[1]);
      if (c.format!=="Team" || m.members!=="now" || !choices.has(x.field))
        issues.set(q.id,"Clear or remap this member field. The leader counts toward the maximum team size.");
      else if (n>=(c.min??0) && (q.required || x.required))
        issues.set(q.id,"Member "+n+" is optional. Clear Required here and in Google Forms.");
    }
  }
  if (m.members==="now") {
    let highest=0;
    for (const [key,id] of seen) {
      const member=/^member_(\d+)_(name|phone|email)$/.exec(key);
      if (!member || !choices.has(key)) continue;
      const n=Number(member[1]);
      highest=Math.max(highest,n);
      if (!seen.has("member_"+n+"_name"))
        issues.set(id,"Map Member "+n+"'s name before using their "+member[2]+".");
    }
    for (let n=1;n<highest;n++) {
      if (!seen.has("member_"+n+"_name"))
        errors.push("Map Member "+n+"'s name or remove the later slots. Number members consecutively from 1.");
    }
  }
  for (const [key,label] of choices) if (mandatory(c,m.members,key) && !seen.has(key)) errors.push("Map "+label+".");
  if (issues.size) errors.push(issues.size+" questions need review.");
  return {errors,warnings,issues};
}
export function changes(a:Structure,b:Structure) {
  const list:string[]=[];
  for (const key of ["email","uri","branching","published"] as const)
    if (a[key]!==b[key]) list.push(key+" · "+a[key]+" → "+b[key]);
  const current=new Map(b.questions.map(q=>[q.id,q]));
  for (const q of a.questions) {
    const next=current.get(q.id);
    if (!next) {list.push("Removed · "+q.title);continue;}
    current.delete(q.id);
    for (const key of ["title","kind","required","section","group","options"] as const) {
      if (key==="title" && normalize(q.title)===normalize(next.title)) continue;
      if (JSON.stringify(q[key])!==JSON.stringify(next[key]))
        list.push(q.title+" · "+key+" · "+JSON.stringify(q[key])+" → "+JSON.stringify(next[key]));
    }
  }
  for (const q of current.values()) list.push("Added · "+q.title);
  return list;
}
export function contextChanged(a:Context|null,b:Context) {
  return !a || (Object.keys(b) as (keyof Context)[]).some(k=>a[k]!==b[k]);
}
export const failures = {
  authorization:"Authorization required. Ask the Owner to test the Forms connection.",
  lost:"Access lost. Check whether the form was deleted or sharing was removed.",
  permission:"Permission denied. Check sharing with the dedicated account and API permissions.",
  unavailable:"Verification unavailable. Retry shortly.",
  quota:"Google quota reached. Retry later.",
  invalid:"Invalid form ID. Check the editor URL.",
  malformed:"Could not verify the structure. Check the form and retry.",
};
