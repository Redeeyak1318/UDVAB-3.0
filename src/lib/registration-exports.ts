export const modes={summary:"Registration summary",roster:"Participant roster",members:"Team members",
  allocated:"Approved and allocated",waiting:"Waiting list",payments:"Payment status"};
export type Mode=keyof typeof modes;
export const columns={
  reference:"Registration reference",event:"Event",type:"Registration type",team:"Team",leader:"Leader or individual",
  participant:"Reported participant",role:"Member role",institution:"Registration institution",department:"Registration department",
  email:"Reported email (unverified)",phone:"Reported phone (unverified)",size:"Size including leader",submitted:"Submitted (IST)",
  approval:"Approval",payment:"Payment status",amount:"Expected INR",allocation:"Allocation",withdrawal:"Withdrawal",
  membership:"Membership",verification:"Account status",queued:"Queue entry (IST)"
};
export const filters={type:["individual","team"],approval:["pending","approved","rejected"],allocation:["pending","allocated","waitlisted","released"],
  payment:["pending","not_required","verified","rejected"],withdrawal:["none","requested","withdrawn","declined"],
  review:["eligible","blocked"],pending:["yes","no"],duplicates:["review","duplicate","distinct","primary"],members:["missing","complete"]};
export type Options={mode:Mode;columns:string[];filters:Record<string,string>};
export type Preview={count:number;registrations:number;token:string};
export function allowed(mode:Mode,finance:boolean){
  return Object.keys(columns).filter(k=>(finance||!["payment","amount"].includes(k))&&
    (["roster","members"].includes(mode)||!["participant","role"].includes(k)));
}
export function validOptions(input:unknown,finance:boolean):input is Options{
  if(!input||typeof input!=="object"||!("mode" in input)||typeof input.mode!=="string"||!Object.hasOwn(modes,input.mode)||
    (input.mode==="payments"&&!finance)||!("columns" in input)||!Array.isArray(input.columns)||
    !input.columns.length||input.columns.length>Object.keys(columns).length||new Set(input.columns).size!==input.columns.length||
    !("filters" in input)||!input.filters||typeof input.filters!=="object"||Array.isArray(input.filters)) return false;
  const mode=Object.keys(modes).find((k):k is Mode=>k===input.mode);
  if(!mode) return false;
  const choices=allowed(mode,finance);
  return input.columns.every((k:unknown)=>typeof k==="string"&&choices.includes(k))&&
    Object.entries(input.filters).every(([key,val])=>typeof val==="string"&&(finance||key!=="payment")&&
      Object.entries(filters).some(([k,v])=>key===k&&v.includes(val)));
}
export function csvCell(value:unknown){
  let s=String(value??"").replaceAll("\0","");
  if(/^[\s\p{Cc}\p{Cf}]*[=+@\-＝＋＠－]/u.test(s)||/^[\t\r\n]/.test(s)) s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
}
export function csv(keys:string[],rows:Record<string,unknown>[]){
  const names:Record<string,string>=columns;
  if(rows.length>2000||!keys.length||keys.some(k=>!Object.hasOwn(names,k))) throw Error("Invalid export");
  return "\uFEFF"+[keys.map(k=>csvCell(names[k])).join(","),...rows.map(row=>keys.map(k=>csvCell(row[k])).join(","))].join("\r\n")+"\r\n";
}
