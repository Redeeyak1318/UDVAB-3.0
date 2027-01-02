import {gates} from "@/services/registration-tools";
import {Scanner} from "./Scanner";
import "../../records/records.css";
export default async function Scan({params}:PageProps<"/manage/dashboard/registrations/[id]/attendance/scan">){
 const {id}=await params;
 return (await gates())[id]?<Scanner key={id} id={id}/>:<p>Attendance access unavailable.</p>;
}
