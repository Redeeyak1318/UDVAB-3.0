"use server";

import { revalidatePath } from "next/cache";
import { requireOwner } from "@/services/team";
import { createClient } from "@/lib/supabase/server";
import { googleAddress, sendInvitation } from "@/lib/email/gmail";
import { invitationLocation } from "@/lib/email/invitation";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const messages = {
  accepted: "Gmail accepted the message for sending. Delivery is not confirmed.",
  expired: "Gmail authorization expired or was revoked. Renew the refresh token or share the link manually.",
  authorization: "Gmail authorization failed. Check the sender and gmail.send permission or share the link manually.",
  configuration: "Check APP_URL and Gmail settings, or copy the invitation link manually.",
  inactive: "The invitation has expired. Create a new invitation.",
  failed: "Gmail rejected the request. Retry later or copy the invitation link.",
  unknown: "Gmail acceptance is unknown. Check Sent before retrying or share the link manually.",
};

function failed(message: string) { return { kind: "error" as const, message }; }
function success(message: string) { return { kind: "success" as const, message }; }

async function deliver(db: Awaited<ReturnType<typeof createClient>>, id: string, created: boolean) {
  const prefix = created ? "Invitation created. " : "";
  const fallback = (message: string) => ({ kind: "warning" as const, message: prefix + message, retryId: id });
  if (!invitationLocation()) return fallback("Configure a valid APP_URL to send or copy a link.");
  try {
    const { data, error } = await db.rpc("claim_invitation_email", { invitation_id: id })
      .single<{ recipient: string; expires_at: string }>();
    if (error?.code === "PT429" || error?.code === "429") {
      return fallback("Email limit reached. Wait at least 60 seconds. Limits are five per address daily and 30 per hour overall.");
    }
    if (error || !data || typeof data !== "object" || !("recipient" in data) ||
        !("expires_at" in data) || typeof data.recipient !== "string" || typeof data.expires_at !== "string") {
      return fallback("Could not authorize sending. Refresh to check whether the invitation is still pending.");
    }
    const result = await sendInvitation(data.recipient, data.expires_at);
    return result === "accepted" ? success(prefix + messages.accepted) : fallback(messages[result]);
  } catch {
    return fallback(messages.unknown);
  }
}

export async function manageTeam(operation: string, input: string) {
  const owner = await requireOwner();
  if (typeof input !== "string" || (operation !== "invite" && !uuid.test(input))) return failed("Invalid request.");
  try {
    const db = await createClient(true);
    if (operation === "resend") return await deliver(db, input, false);
    if (operation === "invite" || operation === "reinvite") {
      const email = googleAddress(input);
      if (operation === "invite") {
        if (!email) return failed("Enter a valid Google account email address.");
        if (email === owner.email?.toLowerCase()) return failed("The Owner already has access.");
        const match = await db.rpc("team_directory").select("active").eq("email", email).maybeSingle<{ active: boolean }>();
        if (match.error) return failed("Could not verify the directory. Please retry.");
        if (match.data) return failed(match.data.active
          ? "This account already has access." : "This account was revoked. Use Reinvite in the Revoked tab.");
      }
      const result = operation === "invite"
        ? await db.rpc("invite_admin", { recipient_email: email })
        : await db.rpc("reinvite_admin", { member_id: input });
      if (result.error?.code === "23505") return failed("An invitation is already pending. Use Resend email in Pending Invitations.");
      if (result.error || typeof result.data !== "string") {
        return failed("Invitation creation could not be confirmed. Refresh the team and check the account before retrying.");
      }
      return await deliver(db, result.data, true);
    }
    if (operation !== "cancel" && operation !== "revoke") return failed("Unknown operation.");
    const result = operation === "cancel"
      ? await db.rpc("revoke_invitation", { invitation_id: input })
      : await db.rpc("set_admin_active", { member_id: input, enabled: false });
    if (result.error) return failed("Change not confirmed. Refresh the team and check the current status.");
    return success(operation === "cancel" ? "Invitation cancelled." : "Administrator access revoked.");
  } catch {
    return failed("The request could not be confirmed. Refresh before retrying.");
  } finally {
    revalidatePath("/manage/dashboard", "layout");
  }
}
