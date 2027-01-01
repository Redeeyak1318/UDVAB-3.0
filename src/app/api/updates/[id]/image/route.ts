import { publicUpdateImage } from "@/services/public-events";

const headers = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
};

export async function GET(_request: Request, { params }: RouteContext<"/api/updates/[id]/image">) {
  const image = await publicUpdateImage((await params).id).catch(() => null);
  if (!image) return new Response(null, { status: 404, headers });
  return new Response(image.stream(), { headers: { ...headers, "Content-Type": image.type } });
}
