import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/payments/money";

export const metadata = { title: "Orders" };
type Order = { id: string; buyer_email: string | null; status: string; method: string; provider: string | null; currency: string; total_minor: number; created_at: string };

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireRole(["admin"]);
  const page = Math.max(1, Math.min(1000, Number.parseInt((await searchParams).page ?? "1", 10) || 1));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_list_orders", { p_offset: (page - 1) * 100 });
  const orders = (data ?? []) as Order[];
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex items-center justify-between"><h1 className="text-2xl font-semibold">Orders and payments</h1><a className="text-sm text-accent" href={`/admin/orders/export?page=${page}`}>Download CSV</a></div>
      {error && <p role="alert" className="text-red-700">Orders could not be loaded.</p>}
      {!error && !orders.length && <p className="text-sm text-navy-500">No orders yet.</p>}
      {orders.length > 0 && <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr className="border-b border-line"><th className="py-2 pr-4">Date</th><th className="pr-4">Buyer</th><th className="pr-4">Total</th><th className="pr-4">Status</th><th>Method</th></tr></thead>
        <tbody>{orders.map((o) => <tr key={o.id} className="border-b border-line"><td className="py-2 pr-4">{o.created_at.slice(0, 10)}</td><td className="pr-4">{o.buyer_email ?? "unknown"}</td><td className="pr-4">{formatMoney(o.total_minor, o.currency)}</td><td className="pr-4">{o.status}</td><td>{o.provider ?? o.method}</td></tr>)}</tbody>
      </table></div>}
      <div className="mt-6 flex gap-4 text-sm text-accent">{page > 1 && <Link href={`?page=${page - 1}`}>← Newer</Link>}{orders.length === 100 && <Link href={`?page=${page + 1}`}>Older →</Link>}</div>
    </div>
  );
}
