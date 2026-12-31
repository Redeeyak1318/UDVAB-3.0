"use client";

import { useEffect } from "react";
import { useFormStatus } from "react-dom";
import { ArrowUpRight, LoaderCircle, LogOut, RotateCw } from "lucide-react";
import { invitationSignIn, invitationSwitch, signIn, signOut, switchAccount } from "./actions";

type Mode = "login" | "logout" | "switch";
const actions = { login: signIn, logout: signOut, switch: switchAccount };
const labels = { login: "Continue with Google", logout: "Sign out", switch: "Switch Google account" };

function Submit({ mode }: { mode: Mode }) {
  const { pending } = useFormStatus();
  const Icon = mode === "logout" ? LogOut : mode === "switch" ? RotateCw : ArrowUpRight;
  return <button className="access-action" disabled={pending} aria-busy={pending}>
    <span aria-live="polite">{pending ? mode === "logout" ? "Signing out…" : "Opening Google…" : labels[mode]}</span>
    {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Icon aria-hidden />}
  </button>;
}

export function AccountAction({ mode, invitation = false }: { mode: Mode; invitation?: boolean }) {
  const action = invitation && mode === "login" ? invitationSignIn
    : invitation && mode === "switch" ? invitationSwitch : actions[mode];
  return <form action={action}><Submit mode={mode} /></form>;
}

export function HistoryGuard() {
  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  return null;
}
