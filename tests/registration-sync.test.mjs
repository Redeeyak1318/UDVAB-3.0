import test from "node:test";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {checkpointReady,classify,instant,normalizeResponse,pagePlan,parsePage,responseQuery} from "../src/lib/google/responses.ts";

const at="2026-04-01T09:00:00.123456789Z";
const answer=(...values)=>({textAnswers:{answers:values.map(value=>({value}))}});
const raw={responseId:"synthetic-1",createTime:at,lastSubmittedTime:at,respondentEmail:" Demo@Example.invalid ",
  answers:{a:answer("  Ananya   দাস "),b:answer("00123"),c:answer("Blue","Amber"),z:answer("private ignored answer")}};
function config(team=false) {
  const fields=["full_name","phone","custom_color","institution","ignore"];
  if (team) fields.push("team_name","member_1_name","member_1_email","member_2_name","member_2_email");
  const ids=["a","b","c","d","z","t","m","e","n","f"];
  const mapping={members:team?"now":"later",fields:fields.map((field,i)=>({id:ids[i],field,
    required:["full_name","team_name","member_1_name"].includes(field)}))};
  return {mapping,version:1,context:{format:team?"Team":"Individual",min:2,max:3},snapshot:{
    questions:mapping.fields.map(x=>({id:x.id,kind:x.id==="c"?"checkbox":"short",options:[]}))}};
}
const single=config();
const team={...raw,answers:{...raw.answers,t:answer("Lab team"),m:answer("Second"),e:answer("Member@Example.invalid")}};
test("individual, Unicode, string phone, multiple answers, no ignored or missing optional values",()=>{
  const row=normalizeResponse(raw,single);
  assert.deepEqual(row.data.fields,{full_name:["Ananya দাস"],phone:["00123"],custom_color:["Amber","Blue"]});
  assert.equal(row.data.respondent,"demo@example.invalid");
  assert.equal(row.data.identity,"review");
  assert.deepEqual(row.reasons,["identity_unproven"]);
  assert.ok(!JSON.stringify(row).includes("private ignored"));
});
test("typed answers cannot establish respondent identity",()=>{
  const row=normalizeResponse({...team,respondentEmail:undefined},config(true));
  assert.equal(row.data.identity,"unverified");
  assert.equal(row.data.respondent,null);
  assert.equal(row.data.members[0].email,"member@example.invalid");
});
test("leader, team and completely empty optional slot",()=>{
  const row=normalizeResponse(team,config(true));
  assert.equal(row.entry,"team");
  assert.deepEqual(row.data.fields.team_name,["Lab team"]);
  assert.equal(row.data.members.length,1);
  assert.deepEqual(row.reasons,["identity_unproven"]);
});
test("minimum, maximum, member gaps and repeated emails",()=>{
  const c=config(true);
  const small=normalizeResponse({...team,answers:{...team.answers,m:undefined,e:undefined}},c);
  assert.ok(small.reasons.includes("team_size"));
  assert.ok(small.reasons.includes("missing_required"));
  c.context.max=2;
  const large=normalizeResponse({...team,answers:{...team.answers,f:answer("MEMBER@example.invalid")}},c);
  for (const code of ["team_size","member_repeated","member_incomplete"]) assert.ok(large.reasons.includes(code));
  assert.ok(normalizeResponse({...team,answers:{...team.answers,e:answer("demo@example.invalid")}},c).reasons.includes("leader_repeated"));
});
test("deferred collection does not invent members",()=>{
  const c=config(true);
  c.mapping.members="later";
  c.mapping.fields=c.mapping.fields.filter(x=>!x.field.startsWith("member_"));
  const row=normalizeResponse(team,c);
  assert.deepEqual(row.data.members,[]);
  assert.equal(row.data.deferred,true);
  assert.ok(!row.reasons.includes("team_size"));
});
test("unsupported answers and missing mandatory fields enter review",()=>{
  const row=normalizeResponse({...raw,answers:{a:{fileUploadAnswers:{answers:[]}}}},single);
  assert.ok(row.reasons.includes("unsupported_answer"));
  assert.ok(row.reasons.includes("missing_required"));
  assert.ok(normalizeResponse(raw,{...single,opens:"2026-05-01T00:00:00Z"}).reasons.includes("outside_window"));
});
test("stable observations on repeat, independent of question and checkbox order",()=>{
  const row=normalizeResponse(raw,single);
  const again=normalizeResponse({...raw,answers:{c:answer("Amber","Blue"),a:raw.answers.a,b:raw.answers.b}},single);
  assert.equal(row.observation,again.observation);
  assert.equal(classify(null,row,1),"new");
  assert.equal(classify({...row,version:1},again,1),"unchanged");
  assert.notEqual(normalizeResponse({...raw,responseId:"other"},single).observation,row.observation);
});
test("nanosecond edits, conflicts, changed mappings and erased identities",()=>{
  const first={...normalizeResponse(raw,single),version:1};
  const next=normalizeResponse({...raw,respondentEmail:"changed@example.invalid",lastSubmittedTime:at.replace("789Z","790Z")},single);
  assert.equal(classify(first,next,1),"edited");
  assert.equal(classify({...next,version:1},first,1),"older");
  assert.equal(classify(first,{...next,updated:first.updated},1),"conflict");
  assert.equal(classify(first,next,2),"mapping_review");
  assert.equal(classify({...first,anonymized:true},next,1),"protected");
  assert.equal(instant("2026-04-01T09:00:00Z"),"2026-04-01T09:00:00.000000000Z");
  assert.equal(instant("2026-02-30T09:00:00Z"),null);
});
test("mocked provider continuation preserves the inclusive filter and opaque token",()=>{
  const token="synthetic+/=&";
  const responses=[{responses:[raw],nextPageToken:token},{}];
  const request=cursor=>{
    const query=new URLSearchParams(responseQuery(at,cursor).toString());
    assert.equal(query.get("filter"),"timestamp >= "+at);
    assert.equal(query.get("pageToken"),cursor);
    return pagePlan(responses.shift(),cursor,single);
  };
  assert.equal(responseQuery(null,null).has("filter"),false);
  const first=request(null);
  assert.equal(first.next,token);
  assert.ok(request(first.next).complete);
});
test("empty final page, pagination, malformed cursor and retry checkpoint",()=>{
  assert.ok(pagePlan({},null,single).complete);
  assert.equal(parsePage({responses:"invalid"},null),null);
  assert.equal(parsePage({nextPageToken:"same"},"same"),null);
  const first=pagePlan({responses:[raw],nextPageToken:"next"},null,single);
  assert.equal(first.complete,false);
  assert.equal(first.next,"next");
  const retry=pagePlan({responses:[{},raw],nextPageToken:"later"},"next",single);
  assert.equal(retry.next,"later");
  assert.equal(retry.complete,false);
  assert.equal(retry.invalid,1);
  assert.equal(retry.rows[0].observation,first.rows[0].observation);
  assert.ok(pagePlan({responses:[raw]},retry.next,single).complete);
});

// Synthetic receipt model for the connection-scoped SQL ledger. No database calls.
function ledger() {
  const unresolved=new Map(),registered=new Set(),seen=new Set();
  return (records,nextPageToken,pass=1)=>{
    const plan=pagePlan({responses:records,nextPageToken},null,single);
    for (const row of plan.rows) {
      for (const key of [row.repairKey,row.anonymousKey]) {
        if (unresolved.get(key)!==pass) unresolved.delete(key);
      }
      seen.add(row.observation);
      registered.add(row.id);
    }
    for (const fault of plan.failed) unresolved.set(fault.key,pass);
    const outcome=plan.next?"running":unresolved.size?"partial":"success";
    return {next:plan.next,failed:unresolved.size,examined:seen.size,total:registered.size,
      success:checkpointReady(plan,{outcome,unresolved:unresolved.size})};
  };
}
test("mixed page advances, later valid pages commit, retries reconcile without duplicate imports",()=>{
  const save=ledger();
  const broken={...raw,responseId:"broken",lastSubmittedTime:"invalid"};
  const other={...raw,responseId:"other"};
  assert.deepEqual(save([raw,broken,broken],"p2"),{next:"p2",failed:1,examined:1,total:1,success:false});
  assert.deepEqual(save([other]),{next:null,failed:1,examined:2,total:2,success:false});
  assert.equal(save([raw,other,broken],undefined,2).failed,1);
  assert.deepEqual(save([raw,other,{...broken,lastSubmittedTime:at}],undefined,3),
    {next:null,failed:0,examined:3,total:3,success:true});
});
test("failure keys contain no submitted data and missing IDs never become registration IDs",()=>{
  const {responseId,...withoutId}=raw;
  const reordered=Object.fromEntries(Object.entries(withoutId).reverse());
  const result=pagePlan({responses:[withoutId,reordered,{...withoutId,responseId:" "}]},null,single);
  assert.equal(result.rows.length,0);
  assert.equal(result.failed.length,1);
  assert.deepEqual(Object.keys(result.failed[0]).sort(),["key","reason"]);
  assert.match(result.failed[0].key,/^[a-f0-9]{64}$/);
  assert.equal(result.failed[0].reason,"NO_ID");
  const save=ledger();
  save([withoutId]);
  assert.equal(save([],undefined,2).success,false);
  assert.equal(save([{...raw,responseId,respondentEmail:"other@example.invalid"}],undefined,3).failed,1);
  assert.equal(save([raw],undefined,4).success,true);
});
test("a malformed sighting dominates a valid one during the same traversal",()=>{
  const save=ledger();
  const broken={...raw,createTime:null};
  save([broken],"more");
  assert.equal(save([raw]).failed,1);
  assert.equal(save([raw],undefined,2).success,true);
  const reverse=ledger();
  reverse([raw],"more");
  assert.equal(reverse([broken]).success,false);
});
test("page failure never becomes a record receipt and local completion cannot advance a checkpoint",()=>{
  assert.equal(pagePlan({responses:null,nextPageToken:"more"},"original",single),null);
  assert.equal(pagePlan({responses:[raw],nextPageToken:42},null,single),null);
  const terminal=pagePlan({},null,single);
  assert.equal(checkpointReady(terminal,{outcome:"partial",unresolved:0}),false);
  assert.equal(checkpointReady(terminal,{outcome:"success",unresolved:1}),false);
  assert.equal(checkpointReady(terminal,{outcome:"success"}),false);
  assert.equal(checkpointReady(pagePlan({nextPageToken:"more"},null,single),{outcome:"success",unresolved:0}),false);
});

// Static contract coverage only. Runtime trigger visibility needs PostgreSQL.
test("sync revision includes operational settings and excludes editor-only changes",async()=>{
  const sql=await readFile(new URL("../supabase/migrations/012_registration_response_sync.sql",import.meta.url),"utf8");
  const helper=sql.split("create function udvab_private.sync_revision(target uuid)")[1].split("$$;")[0];
  const dependencies=new Set(helper.match(/\b[efs]\.\w+/g));
  for (const name of ["f.id","f.active","f.version_no","f.fingerprint","f.review","s.revision",
    "e.participation_type","e.minimum_team_size","e.maximum_team_size","e.registration_deadline",
    "e.registration_url","e.registration_status_override","e.schedule_override","e.publication_status"])
    assert.ok(dependencies.has(name),name);
  for (const name of ["e.updated_at","e.description","e.poster_path","f.draft","f.revision","f.updated_at"])
    assert.ok(!dependencies.has(name),name);
  assert.ok(sql.includes("j.config_revision is distinct from current_revision"));
  assert.ok(!sql.includes("udvab_private.form_revision("));
});
