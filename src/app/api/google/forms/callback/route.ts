// Only the loopback launcher can consume a grant. Discard late callbacks
// without rendering a Next error page containing the incoming query string.
export function GET() {
  return new Response(null, {
    status: 303,
    headers: {
      Location: "/manage/dashboard/registrations/forms",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
    },
  });
}
