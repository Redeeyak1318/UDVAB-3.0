import {attendance} from "@/services/attendance";
const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
export async function POST(request:Request,ctx:RouteContext<"/manage/dashboard/registrations/[id]/attendance/api">){
 const h=request.headers;
 if(h.get("sec-fetch-site")!=="same-origin"||h.get("x-udvab-entry")!=="1"||h.get("content-type")!=="application/json")
   return Response.json({status:"denied"},{headers,status:403});
 const length=Number(h.get("content-length"));
 if(!Number.isSafeInteger(length)||length<1||length>4096)return Response.json({status:"invalid"},{headers,status:400});
 const {id}=await ctx.params;
 const result=await attendance(id,await request.json().catch(()=>null));
 if(typeof result==="string")return new Response(result,{headers:{...headers,"Content-Type":"text/csv; charset=utf-8",
   "Content-Disposition":'attachment; filename="attendance.csv"'}});
 return Response.json(result,{headers});
}
