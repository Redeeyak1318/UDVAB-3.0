import { managedUpdates } from "@/services/managed-updates";
import { Editor } from "../../Editor";

export default async function Edit({params}:PageProps<"/manage/dashboard/updates/[id]/edit">) {
  const {items,item,choices}=await managedUpdates((await params).id);
  return <Editor key={item?.id} item={item} choices={choices} taken={items.filter(i=>i.id!==item?.id).map(i=>i.slug)} />;
}
