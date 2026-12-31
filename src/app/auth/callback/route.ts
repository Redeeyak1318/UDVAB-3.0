import { NextResponse, type NextRequest } from "next/server";
import { applicationOrigin } from "@/lib/auth/origin";
import { createClient } from "@/lib/supabase/server";
import { privateHeaders } from "@/lib/supabase/proxy";

export async function GET(request: NextRequest) {
  const origin = applicationOrigin();
  if (!origin) return new NextResponse("Sign-in unavailable. Please return to the website and retry later.", {
    status: 503, headers: privateHeaders,
  });
  const params = request.nextUrl.searchParams;
  const invitation = request.cookies.get("udvab-invite-return")?.value === "1";
  const destination = new URL(invitation ? "/manage/invitation" : "/manage", origin);
  function finish(reason?: "cancelled" | "failed") {
    if (reason) destination.searchParams.set("signin", reason);
    const response = NextResponse.redirect(destination, { status: 303, headers: privateHeaders });
    response.cookies.delete("udvab-invite-return");
    return response;
  }
  if (params.get("error") === "access_denied" || params.get("error_code") === "access_denied") {
    return finish("cancelled");
  }
  const code = params.get("code");
  if (params.has("error") || params.has("error_code") || !code || params.getAll("code").length !== 1) return finish("failed");
  try {
    const supabase = await createClient(true);
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    return finish(error || !data.session ? "failed" : undefined);
  } catch {
    return finish("failed");
  }
}
