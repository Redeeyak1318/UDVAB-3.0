import { readPolicy } from "@/services/registration-foundation";
import { PolicyEditor } from "./PolicyEditor";

export const metadata={title:"Registration policy | UDVAB 3.0"};
export default async function PolicyPage({params}:PageProps<"/manage/dashboard/registrations/[id]/policy">) {
  const {id}=await params;
  const snapshot=await readPolicy(id);
  return <PolicyEditor key={id} id={id} snapshot={snapshot}/>;
}
