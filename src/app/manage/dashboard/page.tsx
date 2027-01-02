import { formDirectory } from "@/services/form-mapping";
import { Overview } from "@/components/dashboard/Overview";
import { PublicationRefresh } from "@/components/dashboard/PublicationRefresh";
import { organizerProfile } from "@/lib/auth/organizer";
import { dashboardOverview } from "@/services/dashboard";

export const metadata = { title: "Organizer overview | UDVAB 3.0" };

export default async function DashboardPage() {
  const person = await organizerProfile();
  const [data, forms] = await Promise.all([dashboardOverview(),formDirectory()]);
  const statuses = Object.values(forms??{});
  return <>
    <PublicationRefresh at={data.nextChange} serverNow={Date.parse(data.now)} />
    <Overview formSummary={statuses.length ? {total:statuses.length,ready:statuses.filter(x=>x.startsWith("Ready to sync")).length} : null} name={person.name} data={data} />
  </>;
}
