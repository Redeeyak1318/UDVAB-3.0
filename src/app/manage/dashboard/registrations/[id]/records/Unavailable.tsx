import Link from "next/link";
import {registrations} from "@/components/dashboard/navigation";
export function Unavailable({status}:{status:string}) {
  return <section className="desk-panel"><h2 role="alert">{status==="denied"?"Record unavailable or access denied":"Could not load records. Refresh to retry."}</h2>
    <Link href={registrations} prefetch={false}>Return to registrations</Link></section>;
}
