import "server-only";
import {createHash} from "node:crypto";
import {formUrl} from "@/lib/events/registration";
import {normalize,type Structure,type Question} from "./mapping";

export function editorId(input:string) {
  const value=input.trim();
  if (/^1FAIpQL/.test(value)) return null;
  if (/^[\w-]{16,256}$/.test(value)) return value;
  return /^https:\/\/docs\.google\.com\/forms\/(?:u\/\d+\/)?d\/([\w-]{16,256})\/edit(?:#[\w=-]*)?$/.exec(value)?.[1]??null;
}
function record(v:unknown):Record<string,unknown> {
  if (!v || typeof v!=="object" || Array.isArray(v)) throw Error();
  return Object.fromEntries(Object.entries(v));
}
function text(v:unknown,max=4096) {
  if (typeof v!=="string" || v.length>max || v.includes("\0")) throw Error();
  return v;
}
function flag(v:unknown) {
  if (v===undefined) return null;
  if (typeof v!=="boolean") throw Error();
  return v;
}
function list(v:unknown):unknown[] {
  if (!Array.isArray(v) || v.length>2000) throw Error();
  return v;
}
export function structure(raw:unknown,id:string):Structure {
  const form=record(raw);
  const uri=formUrl(text(form.responderUri,2048));
  const title=text(record(form.info).title);
  if (!title.trim() || form.formId!==id || !uri || !/^https:\/\/docs\.google\.com\/forms\/(?:u\/\d+\/)?d\/(?:e\/)?[\w-]+\/viewform\/?$/.test(uri)) throw Error();
  const settings=record(form.settings??{});
  const state=record(record(form.publishSettings??{}).publishState??{});
  const questions:Question[]=[];
  const ids=new Set<string>();
  let section="",branching=false;
  for (const item of list(form.items??[])) {
    const row=record(item);
    const label=text(row.title??"");
    if (row.pageBreakItem) {section=text(row.itemId,128)+" · "+label;continue;}
    const group=row.questionGroupItem ? record(row.questionGroupItem) : null;
    const items=group ? list(group.questions) : row.questionItem ? [record(row.questionItem).question] : [];
    for (const itemQuestion of items) {
      const q=record(itemQuestion);
      const key=text(q.questionId,128);
      if (!/^[\w-]+$/.test(key) || ids.has(key)) throw Error();
      ids.add(key);
      let kind="unsupported";
      const options:string[]=[];
      if (q.textQuestion) kind=flag(record(q.textQuestion).paragraph) ? "paragraph":"short";
      else if (q.dateQuestion) kind=record(q.dateQuestion).includeTime?"date and time":"date";
      else if (q.timeQuestion) kind=record(q.timeQuestion).duration?"duration":"time";
      else if (q.fileUploadQuestion) kind="file upload";
      else if (q.rowQuestion) kind="grid row";
      const choice=q.choiceQuestion ?? (group?.grid ? record(group.grid).columns : undefined);
      if (choice) {
        const field=record(choice);
        if (!group && ["RADIO","DROP_DOWN","CHECKBOX"].includes(text(field.type))) {
          kind=field.type==="DROP_DOWN" ? "dropdown" : text(field.type).toLowerCase();
        }
        for (const option of list(field.options)) {
          const o=record(option);
          if (o.goToSectionId || (o.goToAction && o.goToAction!=="NEXT_SECTION")) branching=true;
          options.push(o.isOther ? "[Other]" : text(o.value??""));
        }
        if (!options.length) throw Error();
      }
      questions.push({id:key,title:q.rowQuestion ? text(record(q.rowQuestion).title??label):label,
        kind:group ? "group · "+kind:kind,section,group:group ? label:"",
        options,required:flag(q.required)??false});
    }
  }
  const result={id,title,uri,questions,branching,email:text(settings.emailCollectionType??"UNKNOWN",64),
    revision:form.revisionId ? text(form.revisionId):null,published:flag(state.isPublished),accepting:flag(state.isAcceptingResponses)};
  if (Buffer.byteLength(JSON.stringify(result))>600000) throw Error();
  return result;
}
export function fingerprint(s:Structure) {
  const questions=s.questions.map(q=>[q.id,normalize(q.title),q.kind,q.required,q.section,q.group,q.options])
    .sort((a,b)=>String(a[0])<String(b[0])?-1:1);
  return createHash("sha256").update(JSON.stringify([s.id,s.uri,s.email,s.published,s.branching,questions])).digest("hex");
}
