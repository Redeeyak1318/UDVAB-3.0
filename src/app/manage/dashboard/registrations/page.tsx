import { eventDirectory } from "@/services/managed-events";
import { Directory } from "./Directory";

export const metadata = {title:"Manage registrations | UDVAB 3.0"};

export default async function Registrations({searchParams}:PageProps<"/manage/dashboard/registrations">) {
  const {items,serverNow} = await eventDirectory();
  const next = items.reduce<number | null>((at,row) => row.nextChange !== null &&
    (at === null || row.nextChange < at) ? row.nextChange : at, null);
  return <Directory saved={(await searchParams).saved==="1"} items={items} now={serverNow} next={next} />;
}
