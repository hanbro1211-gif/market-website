import { NextResponse, type NextRequest } from "next/server";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { csv } from "@/lib/admin/csv";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  await requireRole(["admin"]);
  const page = Math.max(1, Math.min(1000, Number.parseInt(request.nextUrl.searchParams.get("page") ?? "1", 10) || 1));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_list_orders", { p_offset: (page - 1) * 100 });
  if (error) return new NextResponse("Report unavailable", { status: 503 });
  const rows = (data ?? []) as { id: string; buyer_email: string | null; status: string; method: string; provider: string | null; currency: string; total_minor: number; created_at: string }[];
  const body = csv([["order", "date", "buyer", "total", "currency", "status", "method"],
    ...rows.map((o) => [o.id, o.created_at, o.buyer_email, (o.total_minor / 100).toFixed(2), o.currency, o.status, o.provider ?? o.method])]);
  return new NextResponse(body, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="orders-${page}.csv"`, "Cache-Control": "private, no-store" } });
}
