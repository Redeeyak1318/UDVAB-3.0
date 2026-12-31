import { organizerAccess } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";
import { eventId } from "@/lib/events/management";
import { downloadPoster } from "@/services/event-posters";
import { privateHeaders } from "@/lib/supabase/proxy";

export async function GET(_request: Request, context: RouteContext<"/manage/dashboard/events/[id]/poster">) {
  const { id } = await context.params;
  const missing = () => new Response(null, { status: 404, headers: privateHeaders });
  if (!eventId.test(id) || (await organizerAccess()).state !== "authorized") return missing();
  try {
    const db = await createClient();
    const { data, error } = await db.from("events").select("poster_path").eq("id", id).maybeSingle();
    if (error || typeof data?.poster_path !== "string") return missing();
    const image = await downloadPoster(db, data.poster_path);
    return new Response(image, { headers: { ...privateHeaders, "Content-Type": image.type,
      "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox" } });
  } catch { return missing(); }
}
