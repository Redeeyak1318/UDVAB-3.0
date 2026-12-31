import type { Metadata } from "next";
import type { ReactNode } from "react";
import { HistoryGuard } from "./Controls";
import "./manage.css";

export const metadata: Metadata = {
  title: "Organizer access | UDVAB 3.0",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function ManagementLayout({ children }: { children: ReactNode }) {
  return <><HistoryGuard />{children}</>;
}
