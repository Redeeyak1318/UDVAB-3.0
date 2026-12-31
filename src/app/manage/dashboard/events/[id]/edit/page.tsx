import { editorOptions, editEvent } from "@/services/managed-events";
import { Editor } from "../../Editor";

export const metadata = { title: "Edit event | UDVAB 3.0" };

export default async function EditPage({ params }: PageProps<"/manage/dashboard/events/[id]/edit">) {
  const { id } = await params;
  const [record, options] = await Promise.all([editEvent(id), editorOptions()]);
  return <Editor key={id} {...options} {...record} />;
}
