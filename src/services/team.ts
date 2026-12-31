import "server-only";
import { redirect } from "next/navigation";
import { googlePicture, organizerProfile } from "@/lib/auth/organizer";
import { createClient } from "@/lib/supabase/server";
import { invitationLocation, invitationTime } from "@/lib/email/invitation";

export async function requireOwner() {
  const person = await organizerProfile();
  if (!person.owner) redirect("/manage/dashboard");
  return person;
}

type DirectoryRow = {
  display_name: string | null; picture: string | null;
  user_id: string; email: string | null; role: "owner" | "admin"; active: boolean; created_at: string;
};
type Offer = { id: string; email: string; expires_at: string; reinvite_user_id: string | null };

function isDirectoryPage(data: unknown): data is DirectoryRow[] {
  return Array.isArray(data) && data.every((row: unknown) =>
    typeof row === "object" && row !== null &&
    "user_id" in row && typeof row.user_id === "string" &&
    "role" in row && (row.role === "owner" || row.role === "admin") &&
    "active" in row && typeof row.active === "boolean" &&
    "created_at" in row && typeof row.created_at === "string" && Number.isFinite(Date.parse(row.created_at)) &&
    "email" in row && (row.email === null || typeof row.email === "string") &&
    "display_name" in row && (row.display_name === null || typeof row.display_name === "string") &&
    "picture" in row && (row.picture === null || typeof row.picture === "string")
  );
}

// Never present a truncated API page as a complete team or as an empty result.
async function collect<T>(load: (offset: number) => PromiseLike<{
  data: T[] | null; count: number | null; error: unknown;
}>) {
  const result: T[] = [];
  for (;;) {
    const page = await load(result.length);
    if (page.error || !page.data || page.count === null) throw new Error("Directory unavailable");
    result.push(...page.data);
    if (result.length === page.count) return result;
    if (!page.data.length || result.length > page.count) throw new Error("Reload directory");
  }
}

export async function teamDirectory() {
  const person = await requireOwner();
  const db = await createClient();
  const now = new Date().toISOString();
  try {
    const [directory, invitations] = await Promise.all([
      collect<DirectoryRow>(async offset => {
        const { data, count, error } = await db.rpc("team_directory", {}, { count: "exact" })
          .order("role", { ascending: false }).order("created_at").order("user_id").range(offset, offset + 99);
        return { data: isDirectoryPage(data) ? data : null, count, error };
      }),
      collect<Offer>(offset => db.from("admin_invitations")
        .select("id,email,expires_at,reinvite_user_id", { count: "exact" }).is("accepted_at", null)
        .is("revoked_at", null).gt("expires_at", now).order("expires_at").order("id").range(offset, offset + 99)),
    ]);
    if (!directory.some(row => row.role === "owner" && row.active)) return null;
    const members = directory.map(row => ({
      id: row.user_id, owner: row.role === "owner", active: row.active, email: row.email,
      name: row.role === "owner" ? person.name : row.display_name?.trim() || null,
      picture: row.role === "owner" ? person.picture : googlePicture(row.picture),
      since: invitationTime(row.created_at),
      invited: invitations.some(i => i.reinvite_user_id === row.user_id),
    }));
    const pending = invitations.map(i => ({ id: i.id, email: i.email, expiry: invitationTime(i.expires_at) }));
    return { members, pending, location: invitationLocation() };
  } catch { return null; }
}

export type TeamData = NonNullable<Awaited<ReturnType<typeof teamDirectory>>>;
