import { Overview } from "@/components/dashboard/Overview";
import { PublicationRefresh } from "@/components/dashboard/PublicationRefresh";
import { organizerProfile } from "@/lib/auth/organizer";
import { dashboardOverview } from "@/services/dashboard";

export const metadata = { title: "Organizer overview | UDVAB 3.0" };

export default async function DashboardPage() {
  const person = await organizerProfile();
  const data = await dashboardOverview();
  return <>
    <PublicationRefresh at={data.nextChange} serverNow={Date.parse(data.now)} />
    <Overview name={person.name} data={data} />
  </>;
}
