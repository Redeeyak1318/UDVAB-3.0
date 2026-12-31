import { AccessPanel } from "../AccessPanel";
import { redirect } from "next/navigation";
import { organizerAccess } from "@/lib/auth/authorization";
import { AccountAction } from "../Controls";

export const metadata = { title: "Access denied | UDVAB 3.0" };

export default async function AccessDeniedPage() {
  const access = await organizerAccess();
  if (access.state === "authorized") redirect("/manage/dashboard");
  if (access.state !== "denied") redirect("/manage");
  return <AccessPanel>
    <h1>Access denied</h1>
    {access.email && <p className="access-email">{access.email}</p>}
    <p>This Google account is not authorized to access the UDVAB 3.0 management portal.
      Contact the website owner if you believe this is a mistake.</p>
    <AccountAction mode="switch" />
    <div className="access-tools">
      <a href="/manage">Retry access check</a>
      <AccountAction mode="logout" />
    </div>
  </AccessPanel>;
}
