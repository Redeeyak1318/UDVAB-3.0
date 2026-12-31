import Link from "next/link";
import { organizerAccess } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";
import { invitationTime } from "@/lib/email/invitation";
import { AccessPanel } from "../AccessPanel";
import { AccountAction } from "../Controls";
import { acceptInvitation } from "./actions";
import { AcceptButton } from "./AcceptButton";

export const metadata = { title: "Review invitation | UDVAB 3.0" };

type Review = { state: string; invitation_id: string | null; expires_at: string | null };

async function reviewInvitation() {
  try {
    const db = await createClient();
    const { data, error } = await db.rpc("my_admin_invitation").single<Review>();
    return error ? null : data;
  } catch { return null; }
}

const messages = new Map([
  ["missing", "No invitation matches this Google account. Check the invited address or switch accounts."],
  ["cancelled", "This invitation was cancelled. Contact the Owner for a new invitation."],
  ["expired", "This invitation expired. Ask the Owner to invite you again."],
  ["revoked", "Your previous access was revoked. A new invitation from the Owner is required."],
  ["accepted", "This invitation has already been accepted."],
]);

export default async function InvitationPage({ searchParams }: PageProps<"/manage/invitation">) {
  const { signin, review } = await searchParams;
  const access = await organizerAccess();
  if (access.state === "signed-out") return <AccessPanel>
    <h1>Review invitation</h1>
    <p>Sign in with the Google account that received the invitation. You’ll review the invitation before joining.</p>
    {signin && <p role="alert">{signin === "cancelled" ? "Sign-in cancelled." : "Sign-in failed. Please try again."}</p>}
    <AccountAction mode="login" invitation />
  </AccessPanel>;
  if (access.state === "authorized") return <AccessPanel>
    <h1>Already a member</h1>
    <p>You already have organizer access. No invitation is required.</p>
    <Link href="/manage/dashboard" className="access-action">Open dashboard</Link>
    <AccountAction mode="switch" invitation />
  </AccessPanel>;

  const offer = access.state === "denied" ? await reviewInvitation() : null;
  return <AccessPanel>
    <h1>Team invitation</h1>
    {access.state === "denied" && access.email && <p className="access-email">{access.email}</p>}
    {review === "retry" && <p role="alert">Acceptance could not be confirmed. Check the status below.</p>}
    {offer?.state === "pending" && offer.invitation_id && offer.expires_at ? <>
      <p>Join UDVAB 3.0 as an Administrator. You can manage festival content and media. Team access and website settings remain with the Owner.</p>
      <p>Expires {invitationTime(offer.expires_at)}</p>
      <form action={acceptInvitation.bind(null, offer.invitation_id)}><AcceptButton /></form>
    </> : <>
      <p role="status">{messages.get(offer?.state ?? "") ?? "Could not verify this invitation. Please retry or sign in again."}</p>
      <Link href="/manage/invitation" className="access-action">Check again</Link>
    </>}
    <div className="access-tools"><AccountAction mode="switch" invitation /><AccountAction mode="logout" /></div>
  </AccessPanel>;
}
