import {gates} from "@/services/registration-tools";
import {Desk} from "./Desk";
import "../records/records.css";
export default async function Attendance({params}:PageProps<"/manage/dashboard/registrations/[id]/attendance">){
 const {id}=await params;
 const access=(await gates())[id];
 return access?<Desk key={id} id={id} access={access}/>:<p>Attendance access unavailable.</p>;
}
