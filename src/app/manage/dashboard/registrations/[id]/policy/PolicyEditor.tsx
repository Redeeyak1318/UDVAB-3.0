"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { DateTimeInput, validateDateTimes } from "@/components/dashboard/DateTimeInput";
import { registrations } from "@/components/dashboard/navigation";
import { Select, TextInput } from "@/components/ui";
import { fieldTime } from "@/lib/events/management";
import { feeLabel } from "@/lib/events/registration";
import { paymentChoices, teamFormat, type PolicySnapshot } from "@/lib/registration-foundation";
import { savePolicy } from "../../policies";

export function PolicyEditor({id,snapshot}:{id:string;snapshot:PolicySnapshot}) {
  const [base]=useState(snapshot);
  const p=base.settings;
  const choices=paymentChoices(base.fee);
  const [wait,setWait]=useState(p?.waitlist ?? false);
  const [modify,setModify]=useState(p?.modifications ?? false);
  const [withdraw,setWithdraw]=useState(p?.withdrawals ?? false);
  const [message,report]=useState("");
  const [pending,start]=useTransition();
  const router=useRouter();
  const stale=base.event_version!==snapshot.event_version || p?.revision!==snapshot.settings?.revision;
  function submit(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || stale || !validateDateTimes(e.currentTarget)) return;
    const form=new FormData(e.currentTarget);
    start(async()=>{
      try {
        const issue=await savePolicy(id,base.event_version,p?.revision ?? null,form);
        if (issue) report(issue);
        else router.replace(registrations+"?saved=policy");
      } catch {report("Save not confirmed. Check your access and reopen the policy.");}
    });
  }
  return <>
    <header className="ops-bar"><h1>Registration policy</h1><Link href={registrations}>All registrations</Link></header>
    <p className="ops-note">Changes affect future decisions and queue processing. Existing allocations remain reserved. Review payment changes and process eligible entries from Decisions.</p>
    {!base.compatible && <p role="alert" className="ops-note">Event settings changed. This policy needs review. Previous payment method · {p?.payment}. Previous capacity unit · {p?.unit}. Confirm the new choices before saving.</p>}
    <form className="ops-edit" onSubmit={submit}>
      <fieldset disabled={pending}>
        <section className="ops-fields desk-panel"><h2>Payment and approval</h2>
          <Select name="payment" label="Payment method" required
            defaultValue={choices.some(([key])=>key===p?.payment) ? p?.payment : choices.length===1 ? choices[0][0] : ""}>
            {choices.length>1 && <option value="">Choose payment method</option>}
            {choices.map(([key,label])=><option key={key} value={key}>{label}</option>)}
          </Select>
          <Select name="approval" label="Approval" defaultValue={p?.approval==="payment" && !base.fee ? "manual" : p?.approval ?? "manual"}>
            <option value="manual">Manual review</option><option value="automatic">Automatic</option>
            <option value="payment" disabled={!base.fee}>After payment verification</option>
          </Select>
          <p className="ops-wide ops-help">Fee and participation come from registration settings. A blank fee stays unconfirmed.</p>
        </section>
        <section className="ops-fields desk-panel"><h2>Capacity and waitlist</h2>
          <TextInput label="Capacity · blank for unlimited" type="number" min={1} max={2147483647} step={1} name="capacity" required={wait} defaultValue={p?.capacity ?? ""}/>
          <Select label="Count by" name="unit" defaultValue={base.format==="Team" ? p?.unit ?? "participants" : "participants"}>
            <option value="participants">Participants</option>{base.format==="Team" && <option value="teams">Teams</option>}
          </Select>
          <label className="ops-check"><input type="checkbox" name="waitlist" checked={wait} onChange={e=>setWait(e.target.checked)}/>Enable waitlist</label>
          <Select label="Promotion" name="promotion" disabled={!wait} defaultValue={p?.promotion ?? "manual"}>
            <option value="manual">Manual</option><option value="automatic">Automatic</option>
          </Select>
        </section>
        <section className="ops-fields desk-panel"><h2>Entry and team rules</h2>
          <label className="ops-check ops-wide"><input type="checkbox" name="multiple" defaultChecked={p?.multiple}/>Allow multiple entries per participant</label>
          <label className="ops-check"><input type="checkbox" name="modifications" checked={modify} onChange={e=>setModify(e.target.checked)}/>Allow modification requests</label>
          {modify && <DateTimeInput label="Optional modification deadline · IST" name="modify_until" initial={fieldTime(p?.modify_until)}/>}
          {modify && teamFormat(base.format) && <label className="ops-wide ops-check"><input name="replacement_review" type="checkbox" defaultChecked={p?.replacement_review ?? true}/>Require organizer review of team replacements</label>}
          <label className="ops-check"><input type="checkbox" name="withdrawals" checked={withdraw} onChange={e=>setWithdraw(e.target.checked)}/>Allow withdrawals</label>
          {withdraw && <DateTimeInput label="Optional withdrawal deadline · IST" name="withdraw_until" initial={fieldTime(p?.withdraw_until)}/>}
        </section>
      </fieldset>
      <aside className="desk-panel ops-publish"><h2>{base.title}</h2>
        <p>{base.format ?? "Format unconfirmed"} · {feeLabel({registrationFee:base.fee,feeBasis:base.basis==="team" || base.basis==="participant" ? base.basis:null})}</p>
        <p className="technical">{p ? "Saved policy" : "No saved policy"}</p>
        <p role="status">{stale?"Event or policy changed. Reopen before saving.":message}</p>
        {!base.compatible && <label className="ops-check"><input required name="reviewed" value="yes" type="checkbox"/>I reviewed the new fee, approval and capacity settings.</label>}
        <button className="button" disabled={pending || stale}>{pending?"Saving…":"Save policy"}</button>
        <Link href={registrations}>Cancel</Link>
      </aside>
    </form>
  </>;
}
