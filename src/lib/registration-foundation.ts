export const capabilities = [
  ["view_records","View registrations","Read registration details for the permitted events."],
  ["manage_records","Manage records","Correct records and review members, response edits and contact matches. Requires View registrations."],
  ["decide","Approve or reject","Approve, withdraw and promote entries. Requires View registrations."],
  ["verify_payment","Verify payments","Review references and external evidence. Requires View registrations."],
  ["export_records","Export participant information","Requires View registrations. Financial columns also require Verify payments."],
  ["manage_notifications","Manage notifications","Process and retry registration notices. Requires View registrations."],
  ["manage_forms","Manage form connections","Configure verified form sources and field mappings."],
  ["sync","Run synchronization","Start imports and retries for connected forms."],
  ["attendance","Manage attendance","Check passes without general record or payment access."],
  ["manage_policy","Manage registration policies","View and edit the saved policy for an event."],
] as const;
export type Scope = "none" | "global" | "assigned";
export type Access = {revision:string;global:string[];assigned:string[];events:string[]};
export type Policy = {
  revision:string; payment:string; approval:string; capacity:number|null; unit:string;
  waitlist:boolean; promotion:string|null; multiple:boolean; modifications:boolean;
  modify_until:string|null; withdrawals:boolean; withdraw_until:string|null; replacement_review:boolean|null;
};
export type PolicySnapshot = {
  event_version:string; title:string; format:string|null; fee:number|null; basis:string|null;
  compatible:boolean; settings:Policy|null;
};
export function paymentChoices(fee:number|null):ReadonlyArray<readonly [string,string]> {
  if (fee===null) return [["pending","Fee unconfirmed"]] as const;
  if (fee===0) return [["free","Free"]] as const;
  return [["upi","Manual UPI verification"],["venue","Pay at venue"],["external","External payment link"]] as const;
}
export function teamFormat(format:string|null) {
  return format==="Team" || format==="Individual or team";
}
export function scopeFor(access:Access, key:string):Scope {
  return access.global.includes(key) ? "global" : access.assigned.includes(key) ? "assigned" : "none";
}
