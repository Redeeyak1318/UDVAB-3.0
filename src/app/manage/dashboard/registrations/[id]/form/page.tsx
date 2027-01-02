import {syncDirectory} from "@/services/registration-sync";
import {notFound} from "next/navigation";
import {readForms} from "@/services/form-mapping";
import {FormManager} from "./FormManager";
import "./mapping.css";

export const metadata={title:"Form mapping | UDVAB 3.0"};

export default async function MappingPage({params}:PageProps<"/manage/dashboard/registrations/[id]/form">) {
  const {id}=await params;
  const initial=await readForms(id);
  if (!initial) notFound();
  const counts=await syncDirectory();
  return <FormManager canSync={counts?.[id]!==undefined} key={id} initial={initial}/>;
}
