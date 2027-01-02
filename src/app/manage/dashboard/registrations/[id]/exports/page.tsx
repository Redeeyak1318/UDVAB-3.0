import {registrationTools} from "@/services/registration-tools";
import {eventId} from "@/lib/events/management";
import {createClient} from "@/lib/supabase/server";
import {Unavailable} from "../records/Unavailable";
import {ExportForm} from "./ExportForm";
import "../records/records.css";
import "../tools.css";
export const metadata={title:"Registration exports | UDVAB 3.0"};
export default async function Exports({params}:PageProps<"/manage/dashboard/registrations/[id]/exports">){
  const {id}=await params;
  const access=(await registrationTools())[id];
  if(!eventId.test(id)||!access?.download) return <Unavailable status="denied"/>;
  const {data}=await (await createClient()).from("events").select("title").eq("id",id).single();
  if(typeof data?.title!=="string") return <Unavailable status="error"/>;
  return <ExportForm key={id} id={id} title={data.title} finance={access.finance}/>;
}
