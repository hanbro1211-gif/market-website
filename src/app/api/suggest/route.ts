import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { suggestTerms } from "@/lib/marketplace/queries";

export async function GET(request: NextRequest) {
  const q = z.string().trim().min(2).max(60).safeParse(request.nextUrl.searchParams.get("q"));
  if (!q.success) return NextResponse.json({ terms: [] });
  const terms = await suggestTerms(q.data).catch(() => []);
  return NextResponse.json({ terms }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
}
