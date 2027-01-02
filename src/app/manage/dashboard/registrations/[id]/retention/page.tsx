import {notFound} from "next/navigation";
import {requireOwner} from "@/services/team";
import {retention} from "@/services/registration-retention";
import {Privacy} from "./Privacy";
import "../records/records.css";

export default async function Retention({params}:PageProps<"/manage/dashboard/registrations/[id]/retention">){
 await requireOwner();
 const {id}=await params;
 const result=await retention(id,{op:"view",page:1});
 if("error" in result)return <p role="alert">{result.error}</p>;
 if(!("workspace" in result))notFound();
 return <Privacy key={id} id={id} initial={result.workspace}/>;
}
