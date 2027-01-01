import { editEvent } from "@/services/managed-events";
import { Editor } from "../../Editor";

export const metadata = {title:"Registration settings | UDVAB 3.0"};

export default async function EditRegistration({params}:PageProps<"/manage/dashboard/registrations/[id]/edit">) {
  const {event,formUrl} = await editEvent((await params).id);
  return <Editor key={event.id} event={event} formUrl={formUrl} />;
}
