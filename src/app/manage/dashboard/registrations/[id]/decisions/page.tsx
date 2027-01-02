import {registrationTools} from "@/services/registration-tools";
import {decisions} from "@/services/registration-decisions";
import {defaults} from "@/lib/registration-decisions";
import {Unavailable} from "../records/Unavailable";
import {Board} from "./Board";
import "../records/records.css";
import "./decisions.css";

export const metadata={title:"Registration decisions | UDVAB 3.0"};
export default async function DecisionPage({params}:PageProps<"/manage/dashboard/registrations/[id]/decisions">){
  const {id}=await params;
  const result=await decisions(id,defaults);
  return typeof result==="string"?<Unavailable status={result}/>:<Board key={id} id={id} access={(await registrationTools())[id]} initial={result}/>;
}
