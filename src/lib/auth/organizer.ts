import "server-only";
import { requireOrganizer } from "./authorization";

export function canAdminister(role: "owner" | "admin") {
  return role === "owner";
}

export function googlePicture(value: unknown) {
  if (typeof value !== "string" || !URL.canParse(value)) return null;
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password && !url.port &&
    /^lh[0-9]+\.googleusercontent\.com$/.test(url.hostname) ? url.href : null;
}

export async function organizerProfile() {
  const { user, role, memberSince } = await requireOrganizer();
  const profile = user.identities?.find(identity => identity.provider === "google")?.identity_data;
  const name = profile?.full_name ?? profile?.name;
  return {
    name: typeof name === "string" && name.trim() ? name.trim() : "Organizer",
    picture: googlePicture(profile?.picture ?? profile?.avatar_url),
    email: user.email, memberSince, role, owner: canAdminister(role),
  };
}
