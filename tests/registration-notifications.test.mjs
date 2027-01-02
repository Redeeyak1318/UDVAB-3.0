import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {registrationMessage,kinds,deliverOnce,safeHeader} from "../src/lib/registration-notifications.ts";

const base={title:"Synthetic <img src=x> & \"test\"",reference:"demo",approval:"pending",allocation:"pending",withdrawal:"none"};
const render=(events,patch={})=>registrationMessage({...base,kinds:events,...patch},"https://example.invalid/","IEEE & Test");
test("templates cover each trusted event, escape markup and avoid internal routes",()=>{
  for(const k of Object.keys(kinds)){
    const msg=render([k],["allocated","promoted","waitlisted"].includes(k)?
      {approval:"approved",allocation:k==="waitlisted"?"waitlisted":"allocated"}:{});
    assert.ok(safeHeader(msg.subject));
    assert.match(msg.html,/&lt;img src=x&gt; &amp; &quot;test&quot;/);
    assert.doesNotMatch(msg.html,/<img|\/manage|javascript:/);
    assert.match(msg.text,/example.invalid\/events/);
  }
  assert.throws(()=>render(["injected"]));
  assert.throws(()=>render(["allocated"]));
  assert.throws(()=>registrationMessage({...base,kinds:["approved"]},"javascript:alert(1)","test"));
  assert.equal(safeHeader("Title\r\nBcc: anyone"),false);
});
test("approval alone or with waiting list never promises a confirmed place",()=>{
  const approved={approval:"approved"};
  assert.match(render(["approved"],approved).text,/No place has been allocated/);
  assert.match(render(["approved","waitlisted"],{...approved,allocation:"waitlisted"}).text,/No place is reserved/);
  const combined=render(["payment_verified","approved","allocated"],{...approved,allocation:"allocated"});
  assert.match(combined.subject,/approved and place confirmed/);
  assert.match(combined.text,/Payment verified/);
  assert.match(render(["promoted"],{...approved,allocation:"allocated"}).text,/place is confirmed/);
});
test("withdrawn supersedes allocation, payment outcomes stay separate",()=>{
  for(const kind of ["administrative_withdrawal","withdrawal_accepted"]){
    const msg=render([kind],{withdrawal:"withdrawn",approval:"approved",allocation:"allocated"});
    assert.match(msg.text,/withdrawn/);
    assert.doesNotMatch(msg.text,/place is confirmed/);
  }
  for(const kind of ["payment_verified","payment_rejected","payment_reversed","withdrawal_declined"]){
    assert.ok(render([kind]).subject.endsWith(kinds[kind]));
  }
});
test("mocked provider outcomes are classified without an implicit second attempt",async()=>{
  for(const [status,expected] of [[200,"accepted"],[400,"permanent"],[403,"authorization"],[429,"temporary"],[503,"unknown"],[408,"unknown"]]){
    let calls=0;
    assert.equal(await deliverOnce(async()=>{calls++;return {ok:status===200,status};}),expected);
    assert.equal(calls,1);
  }
  assert.equal(await deliverOnce(async()=>{throw Error("private detail");}),"unknown");
});
test("static SQL boundary markers for verification, supersession, retries and permissions",async()=>{
  const sql=await readFile(new URL("../supabase/migrations/015_registration_notifications_exports.sql",import.meta.url),"utf8");
  for(const marker of ["unique(registration_id,transaction_id)","m.provider_slot=0","m.membership='confirmed'",
    "m.identity_source='google_signin'","m.verified_email=udvab_private.google_email","o.recipient_key is distinct",
    "q.attempts<3","case when sending then 'unknown'","q.event_id=target","for update of q skip locked",
    "registration_allowed('manage_notifications',target)","udvab-notice-v1:"]) assert.ok(sql.includes(marker),marker);
});
