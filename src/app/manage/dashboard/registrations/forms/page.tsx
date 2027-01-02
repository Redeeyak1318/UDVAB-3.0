import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { IndustrialStripes } from "@/components/ui";
import { registrations } from "@/components/dashboard/navigation";
import { formsAccount } from "@/lib/google/forms-oauth";
import { formsConnection } from "@/services/google-forms";
import { Connection } from "./Connection";

// Match the local setup response header even on App Router navigation.
export const metadata: Metadata = {
  title: "Google Forms connection | UDVAB 3.0",
  referrer: process.env.NODE_ENV === "development" && process.env.UDVAB_LOCAL_FORMS_SETUP
    ? "same-origin" : "no-referrer",
};

const messages = new Map([
  ["saved","Restart the normal development server and test the new connection."],
  ["session","Setup expired or the Owner session changed. Sign in again and restart authorization."],
  ["restart","Setup is busy or complete. Wait for it to finish before restarting."],
  ["file","The local token could not be saved. Check file permissions and restart setup."],
  ["denied","Consent was cancelled or denied."],
  ["identity","Select the dedicated UDVAB Google account."],
  ["scopes","Review the requested permissions and grant both read-only scopes."],
  ["required","No offline grant was issued. Review Google access and repeat consent."],
  ["expired","Google rejected the grant. Start a new authorization."],
  ["configuration","Check the OAuth client settings."],
  ["unavailable","Setup could not verify the connection. Try again."],
]);

export default async function FormsPage({searchParams}:PageProps<"/manage/dashboard/registrations/forms">) {
  const initial = await formsConnection();
  const mode = process.env.NODE_ENV === "development" && (await headers()).get("host")==="localhost:3000"
    ? process.env.UDVAB_LOCAL_FORMS_SETUP : undefined;
  const setup = mode==="initialize" || mode==="rotate";
  const {result} = await searchParams;
  const message = setup && typeof result==="string" && messages.get(result);
  return <>
    <header className="ops-bar"><h1>Google Forms <IndustrialStripes /></h1>
      <Link href={registrations}>Choose an event to map</Link>
    </header>
    <p className="ops-help break-all">Dedicated account · {formsAccount}</p>
    {message && <p className="ops-note" role="status">{message}</p>}
    <Connection initial={initial} key={initial} />
    <section className="mt-6 grid gap-3">
      <h2>Owner authorization</h2>
      <p className="ops-help">Google grants read-only access to form structure and responses. No responses are imported.</p>
      {setup ? <form method="post" action="/api/google/forms/start">
        <button type="submit" className="button">{mode==="rotate" ? "Rotate authorization" : "Authorize Google Forms"}</button>
      </form> : <p className="ops-help">To authorize or rotate credentials, follow the local setup guide in
        <code className="break-all"> supabase/manual/google-forms-connection.md</code>.</p>}
    </section>
  </>;
}
