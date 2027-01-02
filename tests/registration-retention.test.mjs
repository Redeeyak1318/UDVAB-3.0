import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {period,reviewDate,validCommand,matchesPreview} from "../src/lib/registration-retention.ts";

const subject=randomUUID();
const selection={scope:"single",subject,reason:"request"};
const review={...selection,title:"Synthetic",token:randomUUID(),expires:"2030-01-01T00:00:00Z",
 entries:1,people:3,remaining:1,blocked:0,passes:3,queued:1,admitted:2,approved:1,verified:1,allocated:3};
const sql=await readFile(new URL("../supabase/migrations/017_registration_retention.sql",import.meta.url),"utf8");
test("Manual review, missing dates, IST day boundaries and leap years",()=>{
 assert.equal(period(null),"Manual review only");
 assert.equal(reviewDate(null,30),null);
 assert.equal(reviewDate("invalid",365),null);
 assert.equal(reviewDate("2028-02-28T23:00:00+05:30",null),"2028-02-28T17:30:00.000Z");
 assert.equal(reviewDate("2028-02-28T23:00:00+05:30",1),"2028-02-29T17:30:00.000Z");
 assert.equal(reviewDate("2028-02-28T23:00:00+05:30",30),"2028-03-29T17:30:00.000Z");
});
test("Policy bounds and revision validation",()=>{
 for(const days of [null,1,30,90,180,365,3650])assert.ok(validCommand({op:"policy",days,revision:null}));
 for(const days of [0,-1,3651,1.2,"30",undefined])assert.ok(!validCommand({op:"policy",days,revision:null}));
 assert.ok(!validCommand({op:"policy",days:30,revision:"changed"}));
});
test("Confirmation needs explicit acknowledgement, exact wording and scope",()=>{
 const command={op:"confirm",...selection,token:review.token,typed:"ANONYMIZE",ack:true};
 assert.ok(validCommand(command));
 for(const changes of [{typed:"anonymize"},{ack:false},{ack:"true"},{reason:"other"},{subject:null},{token:""},
   {scope:"batch"},{scope:"batch",subject:null},{op:"erase"}])assert.ok(!validCommand({...command,...changes}));
});
test("Reject mismatched, partial and oversized previews",()=>{
 assert.ok(matchesPreview(selection,review));
 for(const changes of [{subject:randomUUID()},{scope:"batch"},{reason:"retention"},{entries:2,remaining:2},{passes:-1},{token:""},{queued:undefined}])
   assert.ok(!matchesPreview(selection,{...review,...changes}));
 const batch={scope:"batch",subject:null,reason:"retention"};
 const page={...review,...batch,entries:25,remaining:51,people:30};
 assert.ok(matchesPreview(batch,page));
 assert.ok(!matchesPreview(batch,{...page,entries:26}));
 assert.ok(validCommand({op:"preview",...batch}));
});
// Structural guards complement the executable PostgreSQL integration fixture.
test("Owner, fresh session, expiry, stale state and replay boundaries",()=>{
 for(const marker of ["authorize_management('owner',op='confirm')","authorize_management('owner',true)",
   "p.deadline<=clock_timestamp()","version_v is distinct from p.snapshot","auth.jwt()->>'session_id'",
   "challenge=null,snapshot=null,deadline=null","limit 25","Event in progress","Postponed","Cancelled",
   "s.revision,p.revision","udvab_private.decision_version(target)"])assert.ok(sql.includes(marker),marker);
});
test("Suppression precedes provider edits and persistence; only scoped rows are removed",()=>{
 const importer=sql.split("create or replace function udvab_private.import_observation")[1].split("end $$;")[0];
 assert.match(importer,/retention_suppression[\s\S]*return 'unchanged'[\s\S]*select \* into prior/);
 assert.ok(sql.includes("extensions.hmac("));
 assert.ok(sql.includes("where event_id=target and id=any(ids)"));
 for(const table of ["registration_members","registration_history","entry_passes","entry_visits","registration_outbox",
  "notification_attempts","record_pairs","registrations"])assert.ok(sql.includes("delete from udvab_private."+table+" "));
 assert.ok(sql.includes("unit_name='teams' then teams else places"));
 assert.ok(sql.includes("state='processing'"));
});
