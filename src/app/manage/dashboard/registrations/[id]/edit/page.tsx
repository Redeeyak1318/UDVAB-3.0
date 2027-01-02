import { formDirectory } from "@/services/form-mapping";
import { policyEvents } from "@/services/registration-foundation";
import Link from "next/link";
import { registrations } from "@/components/dashboard/navigation";
import { editEvent } from "@/services/managed-events";
import { Editor } from "../../Editor";

export const metadata = {title:"Registration settings | UDVAB 3.0"};

export default async function EditRegistration({params}:PageProps<"/manage/dashboard/registrations/[id]/edit">) {
  const {event,formUrl,locked} = await editEvent((await params).id);
  const [forms,policies]=await Promise.all([formDirectory(),policyEvents()]);
  const path=registrations+"/"+event.id;
  return <>
    <nav className="ops-bar">
      {forms?.[event.id] && <Link href={path+"/form"}>Form mapping</Link>}
      {policies?.includes(event.id) && <Link href={path+"/policy"}>Registration policy</Link>}
    </nav>
    <Editor locked={locked} key={event.id} event={event} formUrl={formUrl} /></>;
}
