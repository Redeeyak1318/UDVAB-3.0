import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {validPass,preview,available,permitted,fields,percent} from "../src/lib/attendance.ts";
const sql=await readFile(new URL("../supabase/migrations/016_registration_attendance.sql",import.meta.url),"utf8");
const owner={owner:true,directory:true,download:true};
const gate={owner:false,directory:false,download:false};
const person={role:"individual",eligibility:"Eligible",visit:null};
test("Only exact opaque codes, no previews, links or IDs",()=>{
 const code="UDV1."+"ab".repeat(32);
 assert.ok(validPass(code));
 for(const bad of [preview,"",null,42,code.toUpperCase(),code+" ",code.slice(1),"https://example.invalid/"+code])assert.equal(validPass(bad),false);
});
test("Individual and team controls are independent",()=>{
 assert.ok(available(owner,"issue",person));
 const leader={...person,role:"leader",visit:"first"};
 const member={...person,role:"member"};
 assert.ok(!available(gate,"manual",leader));
 assert.ok(available(gate,"manual",member));
 assert.ok(!available(owner,"reverse",member));
 assert.ok(available(owner,"reverse",leader));
 assert.ok(available(gate,"manual",{...leader,visit:null,reversed:true}));
});
test("Unconfirmed identity permits only an explicit owner exception",()=>{
 const p={...person,eligibility:"Identity unconfirmed",exception:true};
 assert.ok(available(owner,"exception",p));
 for(const [a,k] of [[gate,"exception"],[owner,"manual"],[owner,"issue"],[gate,"reverse"],[gate,"issue"],[gate,"revoke"]])
   assert.ok(!available(a,k,p));
});
test("Approval, allocation, payment and registration review block admission",()=>{
 for(const eligibility of ["Approval required","No allocated place","Payment required","Registration review required"]){
  for(const op of ["manual","exception","issue"])assert.ok(!available(owner,op,{...person,eligibility}));
 }
});
test("Scope, directory, export and revoked grants",()=>{
 assert.ok(permitted(gate,"qr"));
 assert.ok(!permitted(undefined,"qr"));
 assert.ok(!permitted(gate,"history"));
 assert.ok(!permitted({...gate,download:true},"export"));
 assert.ok(!permitted({...gate,directory:true},"export"));
 assert.ok(permitted({...owner,owner:false},"export"));
 assert.deepEqual(Object.keys(fields),["event","reference","team","participant","role","eligibility","attendance","arrival","method","reversed"]);
});
test("Attendance uses reported participants, including exceptions",()=>{
 assert.equal(percent(1,3),"33%");assert.equal(percent(0,0),"—");assert.equal(percent(3,3),"100%");
});
// Contract regressions only. The disposable PostgreSQL fixture exercises the RPCs.
test("SQL requires live ownership, allocation and registration checks",()=>{
 for(const part of ["decision_facts(r,e,s)","b.approval_state<>'approved'","b.allocation<>'allocated'","'verified','not_required'",
  "m.verified_email=udvab_private.google_email(m.account_id)","m.membership='confirmed'","record_visible(r)","m.membership<>'removed'"])
   assert.ok(sql.includes(part),part);
});
test("SQL scopes pass lookup, revokes before rotation and enforces expiry",()=>{
 assert.match(sql,/passrow\.event_id<>target[^;]+wrong/);
 assert.match(sql,/where person=who and revoked is null;[\s\S]*gen_random_bytes\(32\)[\s\S]*sha256\(convert_to\(credential/);
 assert.match(sql,/passrow\.revoked is not null/);
 assert.match(sql,/passrow\.expires<=clock_timestamp/);
});
test("SQL locks registration, deduplicates retries and isolates replacement occupants",()=>{
 assert.match(sql,/for update of r/);
 assert.match(sql,/unique index one_entry_visit .*event_id,person,occupant\) where reversed is null/);
 assert.match(sql,/new\.occupant:=gen_random_uuid/);
 assert.match(sql,/on conflict do nothing returning id into visit_id/);
 assert.match(sql,/item->>'visit' is distinct from cmd->>'visit'/);
 assert.match(sql,/v\.occupant=p\.occupant and v\.reversed is null/);
});
test("Scanner source stops tracks, pauses on hide and decodes locally",async()=>{
 const scanner=await readFile(new URL("../src/app/manage/dashboard/registrations/[id]/attendance/scan/Scanner.tsx",import.meta.url),"utf8");
 assert.match(scanner,/getTracks\(\).*stop\(\)/);
 assert.match(scanner,/visibilitychange/);
 assert.match(scanner,/decodeFromCanvas\(canvas\)/);
 assert.match(scanner,/stop\(\);setState\("idle"\)[\s\S]+validPass\(code\)/);
 assert.doesNotMatch(scanner,/toDataURL|toBlob|MediaRecorder/);
});

test("012 leader import and 014 department edit preserve the same active visit",async()=>{
 const fixture=await readFile(new URL("../supabase/manual/test_registration_attendance.sql",import.meta.url),"utf8");
 const trigger=sql.slice(sql.indexOf("create function udvab_private.retire_entry"),sql.indexOf("create trigger retire_member"));
 assert.doesNotMatch(trigger,/old\.unverified_details\s+is distinct from\s+new\.unverified_details/i);
 for(const key of ["name","phone","email"]){
   assert.ok(trigger.includes("old.unverified_details->>'"+key+"'"));
   assert.ok(trigger.includes("new.unverified_details->>'"+key+"'"));
 }
 assert.ok(trigger.includes("prior_name is distinct from next_name"));
 assert.ok(trigger.includes("prior_email<>next_email and prior_phone<>next_phone"));
 assert.ok(trigger.includes("#-'{fields,department}'"));
 // Keep the executable DB regression in the same order as the observed failure.
 let offset=0;
 for(const step of ["udvab_private.import_observation(sync_job","pg_temp.act(ev,ids[2],'approve')",
   'unverified_details=\'{"name":"Test 2","email":null}\'','Leader admission','before_count:=',
   "public.change_record(ev,ids[2]",'{"department":"Engineering"}',"Retry after harmless edit",
   "row_v->>'occupant' is distinct from original::text","row_v->>'visit' is distinct from visit::text",
   "is distinct from before_count","'request',gen_random_uuid()))->>'status' is distinct from 'already'"]){
   const at=fixture.indexOf(step,offset);
   assert.ok(at>=offset,step);
   offset=at+step.length;
 }
});
test("Replacements and same-name slot swaps cannot reuse the previous occupant",async()=>{
 const fixture=await readFile(new URL("../supabase/manual/test_registration_attendance.sql",import.meta.url),"utf8");
 assert.ok(sql.includes("old.provider_slot is distinct from new.provider_slot"));
 assert.ok(sql.includes("peer->>'slot'<>old.provider_slot::text"));
 assert.ok(sql.includes("prior_name is distinct from next_name or moved"));
 assert.ok(fixture.includes("occupant<>(row_v->>'occupant')::uuid"));
 assert.ok(fixture.includes("occupant not in (original,prior)"));
});
