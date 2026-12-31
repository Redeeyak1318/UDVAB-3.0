import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { organizerProfile } from "@/lib/auth/organizer";
import { Workspace } from "@/components/dashboard/Workspace";
import { RefreshNotices as RefreshWorkspace } from "@/components/updates/Refresh";
import "./dashboard.css";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const { name, role, picture, owner } = await organizerProfile();
  const compact = (await cookies()).get("udvab-sidebar")?.value === "compact";
  return <Workspace person={{ name, role, picture, owner }} compact={compact}>
    <RefreshWorkspace />
    {children}
  </Workspace>;
}
