import { eventDirectory } from "@/services/managed-events";
import { policyEvents } from "@/services/registration-foundation";
import { Directory } from "./Directory";

export const metadata = {title:"Manage registrations | UDVAB 3.0"};

export default async function Registrations({searchParams}:PageProps<"/manage/dashboard/registrations">) {
  const [{items,serverNow},policies,params] = await Promise.all([eventDirectory(),policyEvents(),searchParams]);
  const next = items.reduce<number | null>((at,row) => row.nextChange !== null &&
    (at === null || row.nextChange < at) ? row.nextChange : at, null);
  return <Directory policies={policies} saved={params.saved==="1" || params.saved==="policy"} items={items} now={serverNow} next={next} />;
}
