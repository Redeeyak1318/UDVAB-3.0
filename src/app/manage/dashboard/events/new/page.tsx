import { editorOptions } from "@/services/managed-events";
import { Editor } from "../Editor";

export const metadata = { title: "Create event | UDVAB 3.0" };

export default async function NewEventPage() {
  return <Editor {...await editorOptions()} event={null} formUrl="" />;
}
