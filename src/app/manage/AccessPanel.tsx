import type { ReactNode } from "react";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { IndustrialStripes } from "@/components/ui";
import Link from "next/link";

export function AccessPanel({ children }: { children: ReactNode }) {
  return <main className="organizer">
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
