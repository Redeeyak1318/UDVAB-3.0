import { recordEvents } from "@/services/registration-records";
import { syncDirectory } from "@/services/registration-sync";
import { formDirectory } from "@/services/form-mapping";
import Link from "next/link";
import { requireOrganizer } from "@/lib/auth/authorization";
import { registrations } from "@/components/dashboard/navigation";
import { eventDirectory } from "@/services/managed-events";
import { policyEvents } from "@/services/registration-foundation";
import { Directory } from "./Directory";

export const metadata = {title:"Manage registrations | UDVAB 3.0"};

export default async function Registrations({searchParams}:PageProps<"/manage/dashboard/registrations">) {
  const [{items,serverNow},policies,params,forms,counts,records] = await Promise.all([eventDirectory(),policyEvents(),searchParams,formDirectory(),syncDirectory(),recordEvents()]);
  const next = items.reduce<number | null>((at,row) => row.nextChange !== null &&
    (at === null || row.nextChange < at) ? row.nextChange : at, null);
  const { role } = await requireOrganizer();
  return <>
    {role === "owner" && <div className="mb-3 text-right"><Link className="technical underline" href={registrations + "/forms"} prefetch={false}>Google Forms connection</Link></div>}
    <Directory records={records} counts={counts} forms={forms} policies={policies} saved={params.saved==="1" || params.saved==="policy"} items={items} now={serverNow} next={next} />
  </>;
}
