"use client";

import { useFormStatus } from "react-dom";
import { ArrowRight } from "lucide-react";

export function AcceptButton() {
  const { pending } = useFormStatus();
  return <button className="access-action" disabled={pending} aria-live="polite">
    {pending ? "Checking invitation…" : "Accept invitation"} <ArrowRight aria-hidden />
  </button>;
}
