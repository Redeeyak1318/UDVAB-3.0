import Link from "next/link";
import { teamDirectory } from "@/services/team";
import { PanelState } from "@/components/dashboard/States";
import { Team } from "./Team";
import "./team.css";

export const metadata = { title: "Team Management | UDVAB 3.0" };

export default async function TeamPage({ searchParams }: PageProps<"/manage/dashboard/team">) {
  const data = await teamDirectory();
  if (!data) return <section className="desk-panel">
    <h1>Team Management</h1>
    <PanelState error="The team directory is unavailable. Check access and database configuration.">No data</PanelState>
    <Link href="/manage/dashboard/team">Retry</Link>
  </section>;
  return <Team data={data} invite={(await searchParams).invite === "1"} />;
}
