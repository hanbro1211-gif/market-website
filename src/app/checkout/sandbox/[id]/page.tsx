import { notFound } from "next/navigation";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { completeSandboxPayment } from "@/app/commerce-actions";
import { sandboxEnabled } from "@/lib/payments/sandbox";
import { formatMoney } from "@/lib/payments/money";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Sandbox checkout", robots: { index: false } };

export default async function SandboxCheckout({ params }: { params: Promise<{ id: string }> }) {
  if (!sandboxEnabled()) notFound();
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data: p } = await supabase.from("purchases").select("id, total_minor, currency, status").eq("id", id).maybeSingle();
  if (!p) notFound();
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <p className="rounded bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">SANDBOX — NO REAL PAYMENT</p>
      <h1 className="mt-4 text-xl font-semibold">Pay {formatMoney(p.total_minor, p.currency)}</h1>
      <p className="mt-2 text-sm text-navy-500">This simulates a provider sending a signed &ldquo;payment succeeded&rdquo; webhook.</p>
      {p.status === "pending" ? <form action={completeSandboxPayment.bind(null, id)} className="mt-6"><Button type="submit">Simulate successful payment</Button></form>
        : <p className="mt-6 text-sm">Status: {p.status}</p>}
    </div>
  );
}
