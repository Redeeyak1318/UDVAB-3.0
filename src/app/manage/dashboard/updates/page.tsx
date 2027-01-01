import { managedUpdates } from "@/services/managed-updates";
import { Directory } from "./Directory";

export default async function Updates({searchParams}:PageProps<"/manage/dashboard/updates">) {
  const {items,next,now}=await managedUpdates();
  return <Directory items={items} next={next} now={now} automatic={(await searchParams).automatic==="1"} />;
}
