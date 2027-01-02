import { formDirectory } from "@/services/form-mapping";
import Link from "next/link";
import { registrations } from "@/components/dashboard/navigation";
import { readPolicy } from "@/services/registration-foundation";
import { PolicyEditor } from "./PolicyEditor";

export const metadata={title:"Registration policy | UDVAB 3.0"};
export default async function PolicyPage({params}:PageProps<"/manage/dashboard/registrations/[id]/policy">) {
  const {id}=await params;
  const snapshot=await readPolicy(id);
  const forms=await formDirectory();
  return <>
    <nav className="ops-bar">
      <Link href={registrations+"/"+id+"/edit"}>Registration settings</Link>
      {forms?.[id] && <Link href={registrations+"/"+id+"/form"}>Form mapping</Link>}
    </nav>
    <PolicyEditor key={id} id={id} snapshot={snapshot}/></>;
}
