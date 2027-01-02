export const defaults={page:1,search:"",approval:"",payment:"",allocation:"",withdrawal:"",blocked:"",review:"",sort:""};
export type Filters=typeof defaults;
export type Row={
  id:string;revision:string;label:string|null;kind:string;submitted:string;approval:string;pay:string;allocation:string;
  withdrawal:string;identity:boolean;ack:boolean;reuse:boolean;eligible:boolean;automatic:boolean;ready:boolean;
  amount:string|null;units:number;position:number|null;queued:string|null;blocks:string[];attention:boolean;
  importReview:boolean;reference:string|null;paymentReview:{action:string;at:string;by:string;reason:string}|null;
};
export type Workspace={
  title:string;version:string;finance:boolean;decide:boolean;policy:string|null;method:string|null;
  fee:string|null;basis:string|null;unit:string|null;capacity:number|null;used:number;remaining:number|null;
  promotion:string|null;requests:boolean;head:string|null;count:number;counts:Record<string,number>;rows:Row[];
};
export const actions={
  approve:["Approve","Reserve capacity if available, join the enabled queue or remain approved without a place."],
  reject:["Reject","Release any place or queue position. An eligible team may be promoted."],
  reopen:["Reopen","Return to pending review and release any place or queue position."],
  allocate:["Allocate or queue","Apply current capacity and queue rules to the whole entry."],
  evaluate:["Evaluate policy","Apply automatic approval only if all checks pass. Capacity rules apply."],
  promote:["Promote","Allocate the first eligible entry in full."],
  continue_queue:["Process queue","Promote up to 20 eligible entries in order, stopping at the first that cannot fit."],
  verify:["Verify payment","Record external evidence. This may trigger policy approval or promotion."],
  deny_payment:["Reject payment","Record failed verification and release any reservation for reconsideration."],
  reverse:["Reopen payment","Return payment to pending and release any reservation for reconsideration."],
  withdraw:["Administrative withdrawal","Withdraw independently of participant requests and release capacity. No refund is issued."],
  accept_request:["Accept withdrawal","Release capacity and remove any queue position. No refund is issued."],
  decline_request:["Decline request","Keep the registration and recheck eligibility."],
  reinstate:["Reinstate for review","Return to pending review without restoring a place or previous priority."]
} as const;
export type Operation=keyof typeof actions;
export type Command={operation:Operation;version:string;subject:string|null;expected:string|null;
  reason:string;ack:boolean;evidence:boolean;conflict:boolean};
export const reasons={review_complete:"Review completed",policy_requirements:"Policy requirements",new_information:"New information",
  evidence_checked:"External evidence reviewed",evidence_mismatch:"Evidence mismatch",participant_request:"Participant request",
  correction_review:"Correction review",organizer_action:"Administrative action",queue_order:"Queue order and capacity"};
export function financeAction(op:Operation){return ["verify","deny_payment","reverse"].includes(op);}
export function fits(remaining:number|null,units:number){return remaining===null||remaining>=units;}
export function available(w:Workspace,r:Row):Operation[] {
  const list:Operation[]=[];
  const withdrawn=r.withdrawal==="withdrawn";
  const space=fits(w.remaining,r.units);
  if(w.decide){
    if(withdrawn) list.push("reinstate");
    else {
      if(r.approval==="pending"&&r.eligible) list.push("approve");
      if(r.approval!=="pending") list.push("reopen");
      if(r.approval!=="rejected") list.push("reject");
      if(r.approval==="pending"&&w.policy&&w.policy!=="manual") list.push("evaluate");
      if(r.ready&&["pending","released"].includes(r.allocation)&&((space&&!w.head)||w.promotion)) list.push("allocate");
      if(r.ready&&w.head===r.id&&space&&w.promotion!=="automatic") list.push("promote");
      if(r.withdrawal==="requested"){
        if(w.requests) list.push("accept_request");
        list.push("decline_request");
      }
      list.push("withdraw");
    }
  }
  if(w.finance){
    if(!withdrawn&&r.pay==="pending"&&Number(r.amount)>0&&["upi","venue","external"].includes(w.method??"")&&!r.blocks.includes("policy_incomplete")){
      if(!r.blocks.some(b=>["team_size","member_structure","member_incomplete","provider_review","collection_deferred"].includes(b))) list.push("verify");
      list.push("deny_payment");
    }
    if(["verified","rejected"].includes(r.pay)||r.blocks.includes("verification_stale")) list.push("reverse");
  }
  return list;
}
export function validReasons(op:Operation):string[]{
  if(["promote","allocate","continue_queue"].includes(op)) return ["queue_order"];
  if(financeAction(op)) return ["evidence_checked","evidence_mismatch","new_information","correction_review"];
  if(op==="approve") return ["review_complete","policy_requirements","new_information","correction_review"];
  if(op==="accept_request"||op==="decline_request") return ["participant_request","policy_requirements","new_information"];
  return ["review_complete","policy_requirements","new_information","correction_review","organizer_action"];
}
export function checkAction(w:Workspace,c:Command):"invalid"|"denied"|"conflict"|"ok"{
  if(!Object.hasOwn(actions,c.operation)||!validReasons(c.operation).includes(c.reason)) return "invalid";
  if(financeAction(c.operation)?!w.finance:!w.decide) return "denied";
  if(w.version!==c.version) return "conflict";
  if(c.operation==="continue_queue") return w.promotion==="automatic"&&!c.subject&&!c.expected?"ok":"invalid";
  const r=w.rows.find(x=>x.id===c.subject);
  if(!r||r.revision!==c.expected) return "conflict";
  if(!available(w,r).includes(c.operation)) return "invalid";
  if(c.operation==="approve"&&!r.identity&&c.ack!==true) return "invalid";
  if(["verify","deny_payment"].includes(c.operation)&&(c.evidence!==true||(r.reuse&&c.conflict!==true))) return "invalid";
  return "ok";
}
export function money(value:string|null){
  if(value===null) return "Unconfirmed";
  const [whole,fraction=""]=value.split(".");
  return "₹"+whole+"."+fraction.padEnd(2,"0").slice(0,2);
}
