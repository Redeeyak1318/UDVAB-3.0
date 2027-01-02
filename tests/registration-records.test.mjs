import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {classify} from "../src/lib/google/responses.ts";
import {initialMapping} from "../src/lib/google/mapping.ts";
import {comparison,contacts,differences,draftOf,flatten,human,normalizePhone,reviewGuard,teamReview} from "../src/lib/registration-records.ts";

const individual={respondent:"EXAMPLE@example.invalid",fields:{full_name:["Demo"],phone:["+91 90000 00001"]},members:[],deferred:false};
const team={...individual,fields:{...individual.fields,team_name:["Lab"]},members:[{slot:1,name:"Member",email:"two@example.invalid"}]};
const proposal={...team,fields:{full_name:["New"],team_name:["Lab"],institution:["School"]}};
const row={id:"one",manage:true,locked:false,revision:"a",config:"c",key:"p",proposal,original:team,
  effective:{...team,fields:{...team.fields,full_name:["Corrected"]}},pairs:[{peer:"two",revision:"b",state:"review",signals:["phone"]}]};
const change=(operation,patch={})=>({expected:"a",operation,payload:{config:"c",key:"p",...patch}});
const migration=await readFile(new URL("../supabase/migrations/013_registration_records.sql",import.meta.url),"utf8");

test("individual patches exclude provider identity and unchanged fields",()=>{
  const base=draftOf(individual);
  assert.equal(base.fields.contact_email,"");
  assert.deepEqual(differences(base,{...base,fields:{...base.fields,contact_email:"new@example.invalid"}}).patch,
    {fields:{contact_email:"new@example.invalid"}});
  assert.equal(flatten(individual).respondent,individual.respondent);
  assert.equal(human("identity_unproven"),"Identity unproven");
});
test("team bounds include the leader and detect missing names and slots",()=>{
  assert.deepEqual(teamReview(team,2,2),[]);
  assert.deepEqual(teamReview(team,3,4),["team_size"]);
  assert.deepEqual(teamReview(team,1,1),["team_size"]);
  assert.ok(teamReview({...team,members:[{slot:2}]},1,3).includes("member_incomplete"));
});
test("deferred collection does not synthesize participants",()=>{
  const doc={...team,deferred:true,members:[]};
  assert.deepEqual(teamReview(doc,2,3),["collection_deferred","team_size"]);
  assert.deepEqual(draftOf(doc).members,[]);
});
test("normalization, repeated member and names-only false positives",()=>{
  assert.equal(normalizePhone("+91 (90000) 00001"),"9000000001");
  assert.equal(normalizePhone("123"),"");
  assert.deepEqual(contacts(individual),["email:example@example.invalid","phone:9000000001"]);
  assert.deepEqual(contacts({...individual,fields:{full_name:["Demo"]},respondent:null}),[]);
  assert.ok(teamReview({...team,members:[{slot:1,name:"Other",email:" example@example.invalid "}]},2,2).includes("repeated_member_contact"));
});
test("duplicate decisions bind the peer and its exact revision",()=>{
  for(const op of ["distinct","duplicate","reopen"]) {
    const decided={...row,pairs:[{...row.pairs[0],state:"distinct"}]};
    assert.equal(reviewGuard(op==="reopen"?decided:row,change(op,{peer:"two",revision:"b"})),"ready");
    assert.equal(reviewGuard(op==="reopen"?row:decided,change(op,{peer:"two",revision:"b"})),"invalid");
    for (const invalid of [{peer:"two",revision:"a"},{peer:"one",revision:"a"},{peer:"elsewhere",revision:"b"}])
      assert.equal(reviewGuard(row,change(op,invalid)),"conflict");
  }
  assert.equal(reviewGuard({...row,pairs:[{...row.pairs[0],state:"review",signals:[]}]},change("duplicate",{peer:"two",revision:"b"})),"invalid");
});
test("a primary or existing duplicate cannot form a new chain",()=>{
  for (const state of ["primary","duplicate"]) {
    const linked={...row,pairs:[...row.pairs,{state,peer:"third"}]};
    assert.equal(reviewGuard(linked,change("duplicate",{peer:"two",revision:"b"})),"invalid");
  }
});
test("comparison retains original, correction and provider values",()=>{
  const data=comparison(row);
  assert.deepEqual(data.find(x=>x.key==="full_name"),{key:"full_name",original:"Demo",before:"Corrected",after:"New",change:"Changed"});
  assert.equal(data.find(x=>x.key==="phone").change,"Removed");
  assert.equal(data.find(x=>x.key==="institution").change,"Added");
  assert.equal(data.find(x=>x.key==="team_name").change,"");
  assert.ok(comparison({...row,proposal:null}).every(x=>!x.change));
});
test("proposal decisions require the latest pending observation",()=>{
  for (const op of ["accept","reject"]) {
    assert.equal(reviewGuard(row,change(op)),"ready");
    assert.equal(reviewGuard(row,change(op,{key:"old"})),"conflict");
    assert.equal(reviewGuard({...row,proposal:null,key:null},change(op)),"conflict");
    assert.equal(reviewGuard({...row,revision:"new"},change(op)),"conflict");
  }
  assert.equal(reviewGuard({...row,locked:true},change("accept")),"denied");
});
test("unchanged rejected observations remain unchanged under 012 classification",()=>{
  const prior={version:2,hash:"same",updated:"02",anonymized:false};
  assert.equal(classify(prior,{updated:"03",hash:"same"},2),"unchanged");
  assert.equal(classify(prior,{updated:"03",hash:"new"},2),"edited");
  assert.equal(classify(prior,{updated:"01",hash:"old"},2),"older");
  assert.equal(classify({...prior,anonymized:true},{updated:"03",hash:"new"},2),"protected");
  assert.equal(reviewGuard(null,change("correct")),"denied");
});
test("discarding local edits restores the managed baseline",()=>{
  const baseline=draftOf(row.effective);
  const local=draftOf(row.effective);
  local.members.pop();
  assert.ok(differences(baseline,local).dirty);
  assert.equal(differences(baseline,draftOf(row.effective)).dirty,false);
  assert.equal(baseline.fields.full_name,"Corrected");
  assert.equal(reviewGuard({...row,manage:false},change("correct")),"denied");
  assert.equal(reviewGuard(row,change("correct",{config:"older"})),"conflict");
});
test("mapping discard uses draft, confirmed then unmapped, preserving required and member mode",()=>{
  const mapping={members:"now",fields:[{id:"q",field:"full_name",required:true}]};
  const source={snapshot:{questions:[{id:"q"}]},versions:[{mapping}],draft:{members:"later",fields:[{id:"q",field:"ignore",required:false}]}};
  assert.deepEqual(initialMapping(source),source.draft);
  assert.deepEqual(initialMapping({...source,draft:null}),mapping);
  assert.deepEqual(initialMapping({...source,draft:null,versions:[]}),{members:"later",fields:[{id:"q",field:"",required:false}]});
});
test("SQL source contract only – decisions preserve observed hash, proposed and imported values",()=>{
  const body=migration.split("create function public.change_record(")[1].split("end $$;")[0];
  assert.match(body,/managed=coalesce\(doc,managed\)/);
  assert.match(body,/if operation='accept' then doc:=r.proposed/);
  assert.match(body,/reviewed_key=case when operation in \('accept','reject'\) then proposal_key/);
  assert.doesNotMatch(body,/\b(imported|proposed|response_hash|account_id|verified_email|approval_state)\s*=/);
  assert.match(migration,/new.response_hash is distinct from old.response_hash/);
});
