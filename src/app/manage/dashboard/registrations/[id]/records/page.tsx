import {registrationTools} from "@/services/registration-tools";
import {defaults} from "@/lib/registration-records";
import {listRecords} from "@/services/registration-records";
import {Directory} from "./Directory";
import {Unavailable} from "./Unavailable";

export default async function Records({params}:PageProps<"/manage/dashboard/registrations/[id]/records">) {
  const {id}=await params;
  const result=await listRecords(id,defaults);
  return typeof result==="string"?<Unavailable status={result}/>:<Directory key={id} id={id} access={(await registrationTools())[id]} initial={result}/>;
}
