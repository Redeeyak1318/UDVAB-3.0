import Link from "next/link";
import { notFound } from "next/navigation";
import { teamDirectory } from "@/services/team";
import { assignmentEvents, readAccess } from "@/services/registration-foundation";
import { team } from "@/components/dashboard/navigation";
import { AccessEditor } from "./AccessEditor";
import "../../events/events.css";

export const metadata={title:"Registration permissions | UDVAB 3.0"};
export default async function PermissionsPage({searchParams}:PageProps<"/manage/dashboard/team/permissions">) {
  const data=await teamDirectory();
  if (!data) throw Error("Team unavailable");
  const admins=data.members.filter(m=>m.active && !m.owner);
  const {member,saved}=await searchParams;
  const selected=admins.find(m=>m.id===member);
  if (member && !selected) notFound();
  const details=selected ? await Promise.all([readAccess(selected.id),assignmentEvents()]) : null;
  return <div className="ops">
    <header className="ops-bar"><h1>Registration permissions</h1><Link href={team}>Team Management</Link></header>
    <p className="ops-help">Owner access is permanent while holding the role. These grants are separate from existing event and schedule editing.</p>
    {saved==="1" && <p className="ops-note" role="status">Registration permissions saved.</p>}
    {selected && details ? <AccessEditor key={selected.id} target={selected.id} name={selected.email || selected.name || selected.id} access={details[0]} events={details[1]}/> :
      <section className="desk-panel"><h2>Select an active administrator</h2>
        {!admins.length && <p>No active administrators.</p>}
        {admins.map(admin=><p className="ops-bar" key={admin.id}>
          <Link className="min-h-11 py-3 underline" prefetch={false} href={team+"/permissions?member="+admin.id}>
            {[admin.name,admin.email].filter(Boolean).join(" · ") || admin.id} →
          </Link>
        </p>)}
      </section>}
  </div>;
}
