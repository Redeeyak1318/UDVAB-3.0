"use client";

import { PanelState } from "@/components/dashboard/States";

export default function WorkspaceError({ reset }: { reset: () => void }) {
  return <section className="desk-panel">
    <h1>Workspace unavailable</h1>
    <PanelState error="We couldn’t load this page. Please try again.">No data</PanelState>
    <button className="button" onClick={reset}>Retry</button>
  </section>;
}
