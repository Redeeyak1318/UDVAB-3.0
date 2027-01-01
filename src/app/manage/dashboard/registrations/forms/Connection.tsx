"use client";

import { useActionState } from "react";
import type { Connection as Status } from "@/services/google-forms";
import { testConnection } from "./actions";

const states = {
  configuration: ["Not configured", "Check the Forms client and registered callback in the server configuration."],
  required: ["Authorization required", "Authorize the dedicated account and grant both read-only permissions."],
  connected: ["Connected", "Google verified the dedicated account and read-only permissions. Individual forms have not been checked."],
  expired: ["Authorization expired", "Repeat local authorization to replace the expired or revoked grant."],
  unavailable: ["Connection unavailable", "Google could not be reached or verified. Try again shortly."],
};

export function Connection({initial}:{initial:Status}) {
  const [status, action, pending] = useActionState(testConnection, initial);
  const [label, help] = states[status];
  return <>
    <div className="ops-note" role="status" aria-atomic="true">
      <strong>{pending ? "Checking connection…" : label}</strong>
      <p className="ops-help">{pending ? "Verifying the grant with Google." : help}</p>
    </div>
    <form action={action}>
      <button className="button" disabled={pending}>Test connection</button>
    </form>
  </>;
}
