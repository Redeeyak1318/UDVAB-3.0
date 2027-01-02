import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {available,checkAction,fits,money} from "../src/lib/registration-decisions.ts";

const row={id:"entry",revision:"v1",approval:"pending",pay:"not_required",withdrawal:"none",
  allocation:"pending",eligible:true,ready:false,identity:false,blocks:[],amount:"0",units:1};
const workspace={version:"policy1",decide:true,finance:true,policy:"manual",method:"free",remaining:1,head:null,promotion:null};
const actions=(patch={},settings={})=>available({...workspace,...settings},{...row,...patch});
function check(op,patch={},settings={},command={}){
  return checkAction({...workspace,rows:[{...row,...patch}],...settings},{operation:op,subject:row.id,
    expected:"v1",version:"policy1",reason:["verify","deny_payment","reverse"].includes(op)?"evidence_checked":op==="continue_queue"?"queue_order":op==="accept_request"?"participant_request":"review_complete",...command});
}
test("unproven identity requires explicit manual acknowledgement",()=>{
  assert.equal(check("approve"),"invalid");
  assert.equal(check("approve",{},{},{ack:true}),"ok");
  assert.equal(check("approve",{identity:true}),"ok");
  assert.equal(row.identity,false);
});
test("manual policy and trusted policy evaluation are separate",()=>{
  assert.ok(!actions().includes("evaluate"));
  for(const policy of ["automatic","payment"]){
    assert.ok(actions({eligible:false},{policy}).includes("evaluate"));
    assert.equal(check("approve",{eligible:false},{policy},{ack:true}),"invalid");
  }
});
test("acknowledgement cannot waive mandatory, team, duplicate, payment or provider blockers",()=>{
  for(const issue of ["missing_required","team_size","duplicate_review","confirmed_duplicate","provider_review","payment_pending","policy_incomplete"]){
    assert.equal(check("approve",{blocks:[issue],eligible:false},{},{ack:true}),"invalid");
  }
});
test("rejection requires reopening before approval",()=>{
  assert.ok(actions().includes("reject"));
  const next=actions({approval:"rejected"});
  assert.ok(next.includes("reopen")&&!next.includes("reject")&&!next.includes("approve"));
});
test("whole individual, team and participant units respect exact boundaries, unlimited and reduced capacity",()=>{
  for(const units of [1,2,5]){
    assert.ok(fits(units,units)&&fits(null,units));
    assert.ok(!fits(units-1,units)&&!fits(0,units));
    const approved={approval:"approved",ready:true,units};
    assert.ok(!actions(approved,{remaining:0}).includes("allocate"));
    assert.ok(actions(approved,{remaining:0,promotion:"automatic"}).includes("allocate"));
  }
});
test("no manual bypass of oversized eligible head, no promotion of ineligible entries",()=>{
  const waiting={approval:"approved",allocation:"waitlisted",ready:true,units:3};
  const manual={promotion:"manual",head:row.id,remaining:3};
  assert.ok(actions(waiting,manual).includes("promote"));
  assert.ok(!actions(waiting,{...manual,remaining:2}).includes("promote"));
  assert.ok(!actions({...waiting,units:1},{...manual,head:"earlier"}).includes("promote"));
  assert.ok(!actions({...waiting,ready:false},manual).includes("promote"));
  assert.ok(!actions(waiting,{...manual,promotion:"automatic"}).includes("promote"));
  assert.ok(!actions({...waiting,allocation:"pending"},{head:"earlier",remaining:4}).includes("allocate"));
});
test("automatic continuation requires decision access",()=>{
  const c={expected:null,subject:null};
  assert.equal(check("continue_queue",{},{promotion:"automatic"},c),"ok");
  assert.equal(check("continue_queue",{},{promotion:"automatic",decide:false},c),"denied");
});
test("withdrawal is single use, participant window differs from administrative withdrawal",()=>{
  assert.deepEqual(actions({withdrawal:"withdrawn"}),["reinstate"]);
  assert.equal(check("withdraw",{withdrawal:"withdrawn"}),"invalid");
  assert.equal(check("accept_request",{withdrawal:"requested"},{requests:false}),"invalid");
  assert.equal(check("accept_request",{withdrawal:"requested"},{requests:true}),"ok");
  assert.equal(check("withdraw",{withdrawal:"requested"},{requests:false}),"ok");
});
test("exact currency display for per-team and per-person SQL amounts",()=>{
  assert.equal(money("125.50"),"₹125.50");
  assert.equal(money("376.50"),"₹376.50");
  assert.equal(money("9007199254740993.01"),"₹9007199254740993.01");
  assert.equal(money(null),"Unconfirmed");
});
test("external evidence and deliberate reference reconciliation required",()=>{
  const paid={pay:"pending",amount:"12.34",reuse:true};
  const w={method:"upi",decide:false};
  assert.equal(check("verify",paid,w),"invalid");
  assert.equal(check("verify",paid,w,{evidence:true}),"invalid");
  assert.equal(check("verify",paid,w,{evidence:true,conflict:true}),"ok");
  assert.equal(check("approve",paid,w,{ack:true}),"denied");
  assert.ok(actions({pay:"verified"},w).includes("reverse"));
  assert.ok(!actions({pay:"verified"},{finance:false}).includes("reverse"));
});
test("revoked access, missing or anonymized rows and stale versions fail closed",()=>{
  assert.equal(check("reject",{},{decide:false}),"denied");
  assert.equal(check("reject",{},{rows:[]}),"conflict");
  assert.equal(check("reject",{revision:"changed"}),"conflict");
  assert.equal(check("reject",{},{version:"policy2"}),"conflict");
});
test("SQL source contract for accepted material edits, rejected observations and preserved imports",async()=>{
  const sql=await readFile(new URL("../supabase/migrations/014_registration_decisions.sql",import.meta.url),"utf8");
  assert.match(sql,/if operation='accept' then doc:=r.proposed/);
  assert.match(sql,/reviewed_key=case when operation in \('accept','reject'\)/);
  assert.match(sql,/a->'members' is distinct from b->'members'/);
  assert.match(sql,/material_reconsideration/);
  assert.match(sql,/order by r.queued_at,r.id limit 1/);
  assert.doesNotMatch(sql,/create (or replace )?function udvab_private.import_observation/);
});
