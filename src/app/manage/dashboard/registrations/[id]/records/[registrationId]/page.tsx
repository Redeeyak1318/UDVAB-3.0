import {registrationTools} from "@/services/registration-tools";
import {readRecord} from "@/services/registration-records";
import {Editor} from "../Editor";
import {Unavailable} from "../Unavailable";

export default async function RecordPage({params}:PageProps<"/manage/dashboard/registrations/[id]/records/[registrationId]">) {
  const {id,registrationId}=await params;
  const result=await readRecord(id,registrationId);
  return typeof result==="string"?<Unavailable status={result}/>:<Editor key={registrationId} id={id} access={(await registrationTools())[id]} initial={result}/>;
}
