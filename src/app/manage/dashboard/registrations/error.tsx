"use client";

import { useRouter } from "next/navigation";
import { PanelState } from "@/components/dashboard/States";

export default function RegistrationError({ reset }: { reset: () => void }) {
  const router = useRouter();
  return <section className="desk-panel"><h1>Registrations</h1>
    <PanelState error="Could not load registration settings. Check your connection and permissions.">No data</PanelState>
    <button className="button" onClick={() => { router.refresh(); reset(); }}>Retry</button>
  </section>;
}
