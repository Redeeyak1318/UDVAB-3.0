export const kinds:Record<string,string>={
  received:"Registration received",approved:"Registration approved",registration_rejected:"Registration declined",
  decision_reopened:"Decision reopened",payment_verified:"Payment verified",payment_rejected:"Payment verification declined",
  payment_reversed:"Payment verification reopened",waitlisted:"Added to the waiting list",promoted:"Promoted from the waiting list",
  allocated:"Place allocated",withdrawal_accepted:"Withdrawal accepted",withdrawal_declined:"Withdrawal request declined",
  administrative_withdrawal:"Registration withdrawn by organizers",reinstated_for_review:"Registration reinstated for review",
  material_reconsideration:"Registration requires another review"
};
export const statuses:Record<string,string>={queued:"Queued",awaiting:"Awaiting verification",processing:"Processing",sent:"Gmail accepted",
  failed:"Failed",unknown:"Outcome unknown",suppressed:"Superseded or suppressed"};
export const explanations:Record<string,string>={
  authorization:"Ask the Owner to check Gmail authorization.",configuration:"Check mailbox and application configuration.",
  temporary:"Temporary service failure.",permanent:"Delivery rejected. Review mailbox configuration.",
  unknown:"Delivery uncertain. Check Sent mail before any further action.",interrupted:"Stopped before dispatch.",
  superseded:"Recipient or registration changed.",limited:"Mailbox limit reached. Try later.",
  empty:"No eligible messages. Refresh the queue.",error:"Processing could not be confirmed. Refresh before retrying.",
  accepted:"Gmail accepted the message for sending.",denied:"Notification access denied."
};
export type Notice={title:string;reference:string;kinds:string[];approval:string;allocation:string;withdrawal:string};
export type Queue={title:string;total:number;counts:Record<string,number>;rows:{
  id:string;kinds:string[];status:string;attempts:number;latest:string|null;created:string;recipient:string|null;error:string|null;retry:boolean
}[]};
export type Delivery="accepted"|"temporary"|"configuration"|"authorization"|"unknown"|"permanent";
export function safeHeader(value:string){
  return value.length>0&&value.length<=160&&/^[ -~]+$/.test(value);
}
function escape(value:string){
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#39;");
}
export function registrationMessage(n:Notice,origin:string,organizer:string){
  const url=new URL("/events",origin);
  if(url.protocol!=="https:"&&!(url.protocol==="http:"&&["localhost","127.0.0.1","[::1]"].includes(url.hostname))) throw Error("Invalid origin");
  if(url.username||url.password||!n.kinds.length||n.kinds.some(k=>!Object.hasOwn(kinds,k))) throw Error("Invalid notice");
  const events=[...new Set(n.kinds)];
  const withdrawn=n.withdrawal==="withdrawn";
  const placed=!withdrawn&&n.approval==="approved"&&n.allocation==="allocated";
  const waiting=!withdrawn&&n.approval==="approved"&&n.allocation==="waitlisted";
  const state=withdrawn?"This registration is withdrawn.":n.approval==="rejected"?"This registration was declined.":
    placed?"Your place is confirmed.":waiting?"You are on the waiting list. No place is reserved.":
    n.approval==="approved"?"Approved. No place has been allocated.":"Your registration is under review. No place is reserved.";
  const last=events[events.length-1];
  if((last==="allocated"||last==="promoted")&&!placed||last==="waitlisted"&&!waiting) throw Error("Inconsistent allocation");
  const heading=events.includes("approved")&&placed?"Registration approved and place confirmed":
    events.includes("approved")&&waiting?"Registration approved for the waiting list":kinds[last];
  const subject="UDVAB 3.0 - "+heading;
  if(!safeHeader(subject)) throw Error("Invalid subject");
  const payment=events.filter(k=>k.startsWith("payment_")).at(-1);
  const notes=[payment&&payment!==last?kinds[payment]+".":"",state,
    withdrawn?"Contact the organizers with your reference if this was unexpected.":
      "Keep your reference for enquiries and check the event listing for updates."].filter(Boolean);
  const title=n.title.replace(/[\r\n]+/g," ");
  const text=["UDVAB 3.0",heading,title,"Registration reference · "+n.reference,...notes,"View events · "+url.href,organizer].join("\r\n\r\n");
  const html=`<!doctype html><html lang="en"><body style="margin:0;background:#f2f0eb;color:#101010">
  <div style="max-width:580px;margin:auto;background:#faf9f6;font:16px/1.55 Arial,Helvetica,sans-serif">
  <div style="background:#101010;color:white;padding:24px;border-bottom:5px solid #ff5000;font:bold 30px Impact,Arial,sans-serif">UDVAB <span style="color:#ff5000">3.0 ///</span></div>
  <div style="padding:24px;overflow-wrap:anywhere"><h1 style="font-size:26px">${escape(heading)}</h1>
  <strong>${escape(title)}</strong><p style="font:14px monospace">Registration reference · ${escape(n.reference)}</p>
  ${notes.map(x=>"<p>"+escape(x)+"</p>").join("")}
  <a style="display:inline-block;padding:14px 20px;color:#101010;background:#ff5000;font-weight:bold;text-decoration:none" href="${escape(url.href)}">View events &#8599;</a></div>
  <div style="padding:18px;border-top:1px solid #b8b5af;font:13px monospace">${escape(organizer)}</div></div></body></html>`;
  return {subject,text,html};
}
export async function deliverOnce(send:()=>Promise<{ok:boolean;status:number}>):Promise<Delivery>{
  try{
    const r=await send();
    if(r.ok) return "accepted";
    if(r.status===429) return "temporary";
    if(r.status===401||r.status===403) return "authorization";
    if(r.status>=500||r.status===408) return "unknown";
    return "permanent";
  }catch{return "unknown";}
}
