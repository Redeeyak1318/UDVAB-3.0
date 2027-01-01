import { managedUpdates } from "@/services/managed-updates";
import { Editor } from "../Editor";

export default async function NewUpdate() {
  const {items,choices}=await managedUpdates();
  return <Editor choices={choices} taken={items.map(row=>row.slug)} />;
}
