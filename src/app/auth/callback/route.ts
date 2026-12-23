import { NextResponse, type NextRequest } from "next/server";
import { landingAfterAuthentication } from "@/lib/auth/finish-login";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const path = await landingAfterAuthentication(supabase);
      return NextResponse.redirect(new URL(path, request.url));
    }
  }
  return NextResponse.redirect(new URL("/login?verification=retry", request.url));
}

