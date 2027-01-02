export const fields={event:"Event",reference:"Registration reference",team:"Team",participant:"Participant",
 role:"Role",eligibility:"Eligibility",attendance:"Attendance",arrival:"Check-in (IST)",method:"Method",reversed:"Has prior reversal"};
export type Access={owner:boolean;directory:boolean;download:boolean};
export type Person={person:string;occupant:string;revision:string;reference?:string;team:string|null;role:string;
 participant:string;eligibility:string;visit:string|null;arrival:string|null;method?:string;exception?:boolean;
 pass?:string|null;expires?:string;expired?:boolean;reversed?:boolean;size?:number;here?:number};
export type Summary={event:string;start:string|null;venue:string|null;total:number;entries:number;eligible:number;
 checked:number;remaining:number;attention:number;last:string|null;matches:number;rows:Person[]};
export type Visit={participant?:string;reference:string;role:string;former:boolean;arrived:string;method:string;reason:string|null;reversed:string|null;correction:string|null};
export const preview="UDVAB-PREVIEW-NOT-VALID";
export function validPass(value:unknown):value is string{
 return typeof value==="string"&&/^UDV1\.[a-f0-9]{64}$/.test(value);
}
export function permitted(a:Access|undefined,op:string){
 if(!a)return false;
 if(["list","manual","qr"].includes(op))return true;
 if(op==="history")return a.directory;
 if(op==="export")return a.directory&&a.download;
 return a.owner&&["exception","reverse","issue","revoke"].includes(op);
}
export function percent(checked:number,total:number){
 return total?Math.round(100*checked/total)+"%":"—";
}
export const messages:Record<string,string>={
 downloaded:"Attendance CSV prepared.",checked:"Checked in",already:"Already checked in",invalid:"Invalid pass or request",wrong:"Pass for a different event",
 expired:"Pass expired",revoked:"Pass revoked",ineligible:"Not eligible for entry",denied:"Access denied. Check your session and event permissions.",
 stale:"Details changed or request already processed. Refresh before retrying.",issued:"Pass issued. Show once, then close.",
 retired:"Pass revoked",reversed:"Check-in reversed",limited:"Export exceeds 2,000 people or 4 MB.",
 error:"Connection or service failure. Check attendance before retrying. Nothing queued."
};

export type Action="manual"|"exception"|"issue"|"revoke"|"reverse";
export function available(access:Access,op:Action,p:Person){
 if(!permitted(access,op))return false;
 switch(op){
   case "manual":return !p.visit&&p.eligibility==="Eligible";
   case "exception":return !p.visit&&p.exception===true&&p.eligibility==="Identity unconfirmed";
   case "reverse":return !!p.visit;
   case "issue":return p.eligibility==="Eligible";
   case "revoke":return !!p.pass;
 }
}
