import Image from "next/image";
import { requireOrganizer } from "@/lib/auth/authorization";
import { AccountAction } from "../Controls";

export const metadata = { title: "Organizer dashboard | UDVAB 3.0" };

function googlePicture(value: unknown) {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password && !url.port &&
    /^lh[0-9]+\.googleusercontent\.com$/.test(url.hostname) ? url.href : null;
}

export default async function DashboardPage() {
  const { user, role } = await requireOrganizer();
  const profile = user.identities?.find(identity => identity.provider === "google")?.identity_data;
  const picture = googlePicture(profile?.picture ?? profile?.avatar_url);
  const name = profile?.full_name ?? profile?.name;
  return <>
    <h1>Dashboard</h1>
    <div className="access-profile">
      {picture && <Image src={picture} width={60} height={60} alt="" unoptimized referrerPolicy="no-referrer" />}
      <div>
        <strong>{typeof name === "string" && name.trim() ? name : "Organizer"}</strong>
        <p>{user.email}</p>
        <span className="technical">Verified role / {role}</span>
      </div>
    </div>
    <p>Access verified. The dashboard is initialized. Festival management tools will be added in a later phase.</p>
    <AccountAction mode="logout" />
  </>;
}
