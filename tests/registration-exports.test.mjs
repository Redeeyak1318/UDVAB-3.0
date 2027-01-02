import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {csv,csvCell,validOptions,modes,allowed} from "../src/lib/registration-exports.ts";

test("Excel BOM, Unicode, quotes, commas, embedded newlines and empty output",()=>{
  assert.equal(csv(["team"],[]),'\uFEFF"Team"\r\n');
  assert.equal(csv(["team"],[{team:'দল, "সৃষ্টি"\nLab'}]),'\uFEFF"Team"\r\n"দল, ""সৃষ্টি""\nLab"\r\n');
  assert.equal(csvCell(null),'""');
});
test("formula hazards after whitespace, invisible controls and fullwidth operators",()=>{
  for(const value of ["=1+2"," +1","\r\n=1","\u0001@x","\u200b-1","\t123","\uFEFF＝1","\0+42"]){
    assert.ok(csvCell(value).startsWith('"\''),value);
  }
  assert.equal(csvCell("Test-2"),'"Test-2"');
});
test("allowlists reject raw keys, duplicate columns and unauthorized payment queries",()=>{
  const base={mode:"summary",columns:["reference"],filters:{}};
  for(const mode of Object.keys(modes)){
    assert.ok(validOptions({...base,mode,columns:allowed(mode,true)},true));
  }
  for(const columns of [[],["reference","reference"],["participant"],["imported"],["payment_reference"],["approval_state"],["__proto__"]])
    assert.equal(validOptions({...base,columns},true),false);
  for(const patch of [{mode:"payments"},{columns:["payment"]},{columns:["amount"]},{filters:{payment:"verified"}},{filters:{event_id:"other"}}])
    assert.equal(validOptions({...base,...patch},false),false);
  assert.equal(validOptions({...base,filters:{approval:"approved"}},false),true);
});
test("row limits reject oversize instead of truncating",()=>{
  const rows=Array.from({length:2000},()=>({team:"sample"}));
  assert.equal(csv(["team"],rows).split("\r\n").length,2002);
  assert.throws(()=>csv(["team"],[...rows,{}]));
});
test("static projection and download guard markers",async()=>{
  const sql=await readFile(new URL("../supabase/migrations/015_registration_notifications_exports.sql",import.meta.url),"utf8");
  const body=sql.split("create function public.registration_export")[1];
  for(const marker of ["r.event_id=target","record_visible(r)","m.anonymized_at is null","limit 2001","bytes>4000000",
    "registration_allowed('export_records',target)","confirmation is distinct from token","where k=any(cols)"]) assert.ok(body.includes(marker),marker);
  assert.doesNotMatch(body,/payment_reference|response_id/);
  assert.match(sql,/limit 12 offset/);
});
