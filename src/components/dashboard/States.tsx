import { Inbox, TriangleAlert } from "lucide-react";

export function PanelState({ error, children }: { error?: string | null; children: string }) {
  const Icon = error ? TriangleAlert : Inbox;
  return <p className="desk-state" role={error ? "alert" : "status"}>
    <Icon size={22} aria-hidden />{error || children}
  </p>;
}
