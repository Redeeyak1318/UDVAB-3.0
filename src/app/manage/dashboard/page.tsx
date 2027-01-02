import {registrationTools} from "@/services/registration-tools";
import { syncDirectory } from "@/services/registration-sync";
import { formDirectory } from "@/services/form-mapping";
import { Overview } from "@/components/dashboard/Overview";
import { PublicationRefresh } from "@/components/dashboard/PublicationRefresh";
import { organizerProfile } from "@/lib/auth/organizer";
import { dashboardOverview } from "@/services/dashboard";

export const metadata = { title: "Organizer overview | UDVAB 3.0" };

export default async function DashboardPage() {
  const person = await organizerProfile();
  const [data, forms, counts,tools] = await Promise.all([dashboardOverview(),formDirectory(),syncDirectory(),registrationTools()]);
  const records=Object.keys(tools).filter(id=>tools[id].records);
  const statuses = Object.values(forms??{});
  return <>
    <PublicationRefresh at={data.nextChange} serverNow={Date.parse(data.now)} />
    <Overview attendance={Object.values(tools).some(t=>t.attendance)} notifications={Object.values(tools).some(t=>t.notify)} exportsEnabled={Object.values(tools).some(t=>t.download)} records={records.length>0} submissions={counts && Object.keys(counts).length?Object.values(counts).reduce((a,b)=>a+b,0):null} formSummary={statuses.length ? {total:statuses.length,ready:statuses.filter(x=>x.startsWith("Ready to sync")).length} : null} name={person.name} data={data} />
  </>;
}
