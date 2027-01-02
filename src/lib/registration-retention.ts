export const reasons={request:"Individual privacy request",retention:"Retention review",minimization:"Data minimization"};
export type Reason=keyof typeof reasons;
export type Selection={scope:"single"|"batch";subject:string|null;reason:Reason};
export type Review=Selection&{token:string;expires:string;title:string;entries:number;people:number;blocked:number;
 remaining:number;passes:number;queued:number;admitted:number;approved:number;verified:number;allocated:number};
export type Workspace={
 title:string;days:number|null;revision:string|null;due:string|null;end:string|null;gate:string|null;page:number;
 total:number;blocked:number;eligible:number;totals:{entries:number;people:number;admitted:number;approved:number;verified:number;allocated:number};
 rows:{id:string;people:number;blocker:string|null}[];
 history:{occurred:string;scope:string;reason:string;days:number|null;entries:number;people:number;admitted:number}[];
};
export type Command={op:"view";page:number}|{op:"policy";days:number|null;revision:string|null}|
 ({op:"preview"}&Selection)|({op:"confirm";token:string;ack:boolean;typed:string}&Selection);
export type Result={workspace:Workspace}|{review:Review}|{count:number}|{error:string};
const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const validId=(v:unknown)=>typeof v==="string"&&uuid.test(v);
export function validCommand(c:Command){
 if(!c||typeof c!=="object")return false;
 if(c.op==="view")return Number.isInteger(c.page)&&c.page>=1&&c.page<=1000000;
 if(c.op==="policy")return (c.days===null||Number.isInteger(c.days)&&c.days>=1&&c.days<=3650)&&
   (c.revision===null||validId(c.revision));
 if(c.op!=="preview"&&c.op!=="confirm")return false;
 if(c.scope==="batch"&&c.reason==="request")return false;
 if(typeof c.reason!=="string"||!Object.hasOwn(reasons,c.reason))return false;
 if(!(c.scope==="single"?validId(c.subject):c.scope==="batch"&&c.subject===null))return false;
 return c.op==="preview"||validId(c.token)&&c.ack===true&&c.typed==="ANONYMIZE";
}
export function period(days:number|null){return days===null?"Manual review only":days+" days";}

export function reviewDate(end:string|null,days:number|null){
 if(!end||!Number.isFinite(Date.parse(end)))return null;
 const due=new Date(Date.parse(end)+(days??0)*86400000);
 return Number.isFinite(due.valueOf())?due.toISOString():null;
}
export function matchesPreview(selection:Selection,review:Review){
 return review.scope===selection.scope&&review.reason===selection.reason&&review.subject===selection.subject&&
   validId(review.token)&&Number.isFinite(Date.parse(review.expires))&&typeof review.title==="string"&&
   [review.entries,review.people,review.remaining,review.passes,review.queued,review.blocked,review.admitted,
    review.approved,review.verified,review.allocated].every(n=>Number.isSafeInteger(n)&&n>=0)&&
   review.entries>0&&review.entries<=25&&review.people>=review.entries&&review.remaining>=review.entries&&
   (selection.scope==="batch"||review.entries===1);
}
