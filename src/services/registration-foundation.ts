import "server-only";

import { notFound } from "next/navigation";
import { requireOrganizer } from "@/lib/auth/authorization";
import { eventId } from "@/lib/events/management";
import { createClient } from "@/lib/supabase/server";
import type { Access, PolicySnapshot, Policy } from "@/lib/registration-foundation";
import { requireOwner } from "./team";
import { allRows } from "./managed-events";

function object(value:unknown):value is Record<string,unknown> {
  return !!value && typeof value==="object" && !Array.isArray(value);
}
function strings(value:unknown):value is string[] {
  return Array.isArray(value) && value.every(entry=>typeof entry==="string");
}
function optional(value:unknown):value is string|null { return value===null || typeof value==="string"; }
function settings(value:unknown):value is Policy {
  return object(value) && typeof value.revision==="string" && eventId.test(value.revision) &&
    typeof value.payment==="string" && typeof value.approval==="string" && typeof value.unit==="string" &&
    (value.capacity===null || Number.isInteger(value.capacity)) && typeof value.waitlist==="boolean" &&
    optional(value.promotion) && typeof value.multiple==="boolean" && typeof value.modifications==="boolean" &&
    optional(value.modify_until) && typeof value.withdrawals==="boolean" && optional(value.withdraw_until) &&
    (value.replacement_review===null || typeof value.replacement_review==="boolean");
}
export async function policyEvents():Promise<string[]|null> {
  await requireOrganizer();
  const db=await createClient();
  const {data,error}=await db.rpc("registration_policy_events");
  return !error && strings(data) ? data : null;
}
export async function readPolicy(id:string):Promise<PolicySnapshot> {
  await requireOrganizer();
  if (!eventId.test(id)) notFound();
  const db=await createClient();
  const {data,error}=await db.rpc("registration_policy",{target:id});
  if (error?.code==="42501" || (!error && !data)) notFound();
  const row:unknown=data;
  if (error || !object(row) || typeof row.title!=="string" || typeof row.event_version!=="string" ||
      !optional(row.format) || !optional(row.basis) || !(row.fee===null || typeof row.fee==="number") ||
      typeof row.compatible!=="boolean" || !(row.settings===null || settings(row.settings))) {
    throw Error("Policy unavailable");
  }
  return {title:row.title,format:row.format,fee:row.fee,basis:row.basis,compatible:row.compatible,
    settings:row.settings,event_version:row.event_version};
}
export async function readAccess(id:string):Promise<Access> {
  await requireOwner();
  if (!eventId.test(id)) notFound();
  const db=await createClient();
  const {data,error}=await db.rpc("registration_access",{target:id});
  if (!error && !data) notFound();
  const row:unknown=data;
  if (error || !object(row) || typeof row.revision!=="string" || !strings(row.global) ||
      !strings(row.assigned) || !strings(row.events)) throw Error("Access unavailable");
  return {revision:row.revision,global:row.global,assigned:row.assigned,events:row.events};
}
export async function assignmentEvents() {
  await requireOwner();
  const db=await createClient();
  return allRows<{id:string;title:string;slug:string}>(offset=>db.from("events")
    .select("id,title,slug",{count:"exact"}).order("title").order("id").range(offset,offset+499));
}
