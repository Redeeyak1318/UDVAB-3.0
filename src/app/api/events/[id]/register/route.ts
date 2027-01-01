import { publicForm } from "@/services/public-events";

const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex" };

export async function GET(_request: Request, { params }: RouteContext<"/api/events/[id]/register">) {
  try {
    const link = await publicForm((await params).id);
    if (!link) return new Response("Registration is unavailable. Return to Events for the latest status.", { status: 404, headers });
    return new Response(null, { status: 303, headers: { ...headers, Location: new URL(link).href } });
  } catch {
    return new Response("Registration could not be checked. Please try again.", { status: 503, headers });
  }
}
