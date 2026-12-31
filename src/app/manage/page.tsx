import { AccessPanel } from "./AccessPanel";
import { redirect } from "next/navigation";
import { organizerAccess } from "@/lib/auth/authorization";
import { AccountAction } from "./Controls";

export default async function ManagePage({ searchParams }: PageProps<"/manage">) {
  const access = await organizerAccess();
  if (access.state === "authorized") redirect("/manage/dashboard");
  if (access.state === "denied") redirect("/manage/access-denied");
  if (access.state === "error") return <AccessPanel>
    <h1>Access check unavailable</h1>
    <p role="alert">We couldn’t verify your access. Please try again.</p>
    <a className="access-action" href="/manage">Retry access check</a>
    <AccountAction mode="logout" />
  </AccessPanel>;

  const { signin } = await searchParams;
  return <AccessPanel>
    <h1>Organizer<br />access</h1>
    <p>Sign in with your authorized Google account to manage festival operations.</p>
    {signin === "cancelled" && <p role="status">Sign-in cancelled. You can try again.</p>}
    {signin === "failed" && <p role="alert">Sign-in couldn’t be completed. Start again with Google.</p>}
    <AccountAction mode="login" />
  </AccessPanel>;
}
