"use server";

import { revalidatePath } from "next/cache";
import { requireOrganizer } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";
import { eventId, fieldTime } from "@/lib/events/management";
import { paymentChoices, teamFormat } from "@/lib/registration-foundation";
import { readPolicy } from "@/services/registration-foundation";

const conflict="The event or policy changed. Reload and review the latest settings.";
export async function savePolicy(id:string,version:string,expected:string|null,form:FormData) {
  await requireOrganizer();
  if (typeof id!=="string" || !eventId.test(id) || !(form instanceof FormData)) return conflict;
  const current=await readPolicy(id);
  const prior=current.settings;
  if (current.event_version!==version || (prior?.revision ?? null)!==expected) return conflict;
  if (!current.compatible && form.get("reviewed")!=="yes") return "Review the changed event settings before saving.";
  function text(name:string) {
    const value=form.get(name);
    return typeof value==="string" ? value.trim() : "";
  }
  function deadline(name:string,original?:string|null) {
    const value=text(name);
    if (!value) return null;
    if (original && fieldTime(original)===value) return original;
    const ms=Date.parse(value+"+05:30");
    if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) || !Number.isFinite(ms)) return false;
    const iso=new Date(ms).toISOString();
    return fieldTime(iso).slice(0,16)===value ? iso : false;
  }
  const payment=text("payment"), approval=text("approval"), unit=text("unit");
  if (!paymentChoices(current.fee).some(([value])=>value===payment)) return "Select a payment method matching the event fee.";
  if (!["automatic","manual","payment"].includes(approval) || (approval==="payment" && !current.fee))
    return "Payment approval needs a paid event with a payment method.";
  if (unit!=="participants" && !(unit==="teams" && current.format==="Team")) return "Team capacity requires a team-only event.";
  const size=text("capacity");
  if (size && (!/^[1-9]\d*$/.test(size) || Number(size)>2147483647)) return "Enter a positive whole number for capacity or leave it blank.";
  const waitlist=form.has("waitlist"), promotion=text("promotion");
  if (waitlist && (!size || !["manual","automatic"].includes(promotion))) return "Waitlists need a capacity and promotion method.";
  const modifications=form.has("modifications"), withdrawals=form.has("withdrawals");
  const modify_until=modifications ? deadline("modify_until",prior?.modify_until) : null;
  const withdraw_until=withdrawals ? deadline("withdraw_until",prior?.withdraw_until) : null;
  if (modify_until===false || withdraw_until===false) return "Enter complete IST deadlines or clear them.";
  const settings={payment,approval,unit,capacity:size?Number(size):null,waitlist,promotion:waitlist?promotion:null,
    multiple:form.has("multiple"),modifications,modify_until,withdrawals,withdraw_until,
    replacement_review:modifications && teamFormat(current.format) ? form.has("replacement_review") : null};
  const db=await createClient(true);
  const {data,error}=await db.rpc("save_registration_policy",{target:id,event_version:version,expected,settings});
  if (error?.code==="40001") return conflict;
  if (error || typeof data!=="string") return "Policy not saved. Check access and the event settings.";
  revalidatePath("/manage/dashboard","layout");
  return null;
}
