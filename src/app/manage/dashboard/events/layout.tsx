import type { ReactNode } from "react";
import { requireOrganizer } from "@/lib/auth/authorization";
import "./events.css";

export const metadata = { robots: { index: false, follow: false, nocache: true } };

export default async function EventsLayout({ children }: { children: ReactNode }) {
  await requireOrganizer();
  return <div className="ops">{children}</div>;
}
