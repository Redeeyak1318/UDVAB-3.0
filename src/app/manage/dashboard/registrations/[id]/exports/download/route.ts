import {exportRecords} from "@/services/registration-exports";
import {object} from "@/lib/google/responses";

const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff","Referrer-Policy":"no-referrer"};
export async function POST(request:Request,context:RouteContext<"/manage/dashboard/registrations/[id]/exports/download">){
  if(request.headers.get("x-udvab-export")!=="1"||request.headers.get("sec-fetch-site")!=="same-origin"||
    request.headers.get("content-type")!=="application/json") return new Response(null,{status:403,headers});
  const size=Number(request.headers.get("content-length"));
  if(!Number.isSafeInteger(size)||size<1||size>4096) return new Response(null,{status:413,headers});
  const body:unknown=await request.json().catch(()=>null);
  if(!object(body)||!(body.token===null||typeof body.token==="string")) return new Response(null,{status:400,headers});
  const {id}=await context.params;
  const result=await exportRecords(id,body.options,body.token);
  if(typeof result==="string") return Response.json({error:result},{status:result==="denied"?403:result==="changed"?409:400,headers});
  if("body" in result) return new Response(result.body,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8",
    "Content-Disposition":'attachment; filename="'+result.name+'"'}});
  return Response.json(result,{headers});
}
