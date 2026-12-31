import { AccountAction } from "../../Controls";
import { Avatar } from "@/components/dashboard/Avatar";
import { IndustrialStripes } from "@/components/ui";
import { organizerProfile } from "@/lib/auth/organizer";
import { site } from "@/config/site";

export const metadata = { title: "My Profile | UDVAB 3.0" };

export default async function ProfilePage() {
  const person = await organizerProfile();
  const since = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: site.timeZone });
  return <>
    <div className="desk-heading"><h1>My Profile <IndustrialStripes /></h1></div>
    <section className="desk-panel desk-profile">
      <div><Avatar name={person.name} picture={person.picture} size={76} />
        <div><h2>{person.name}</h2><span className="technical">Active {person.role}</span></div></div>
      <dl>
        <div><dt>Email</dt><dd>{person.email ?? "Unavailable"}</dd></div>
        <div><dt>Access role</dt><dd>{person.role === "owner" ? "Owner" : "Admin"}</dd></div>
        <div><dt>Sign-in provider</dt><dd>Google</dd></div>
        <div><dt>Member since</dt><dd>{since.format(Date.parse(person.memberSince))}</dd></div>
      </dl>
      <AccountAction mode="logout" />
    </section>
  </>;
}
