import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { IndustrialStripes } from "@/components/ui";
import { HistoryGuard } from "./Controls";
import "./manage.css";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Organizer access | UDVAB 3.0",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

export default function ManagementLayout({ children }: { children: ReactNode }) {
  return <main className="organizer">
    <HistoryGuard />
    <header>
      <div className="access-brand">UDVAB <span>3.0</span></div>
      <span className="technical"><LockKeyhole size={15} aria-hidden /> Private access</span>
    </header>
    <div className="access-panel">
      <IndustrialStripes />
      {children}
      <Link className="access-back" href="/"><ArrowLeft size={18} aria-hidden /> Return to website</Link>
    </div>
    <footer className="technical">IEEE Dibrugarh University Student Branch</footer>
  </main>;
}
