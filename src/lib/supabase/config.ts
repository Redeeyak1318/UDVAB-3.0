export const cookieOptions = { name: "udvab-organizer", path: "/", sameSite: "lax" } as const;

export function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Organizer sign-in is unavailable.");
  return { url, key };
}
