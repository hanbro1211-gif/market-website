import Link from "next/link";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Order status" };

export default async function SuccessPage({ searchParams }: { searchParams: Promise<{ purchase?: string }> }) {
  const { purchase } = await searchParams;
  const id = z.string().uuid().safeParse(purchase);
  const supabase = await createClient();
  const { data: p } = id.success ? await supabase.from("purchases").select("status").eq("id", id.data).maybeSingle() : { data: null };
  // The browser redirect is NOT proof of payment: the status below comes only from the verified webhook.
  const status = p?.status as string | undefined;
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <h1 className="text-2xl font-semibold">{status === "paid" ? "Payment confirmed" : status === "needs_review" ? "Payment needs a check" : "Waiting for payment confirmation"}</h1>
      <p className="mt-3 text-sm text-navy-500">
        {status === "paid" ? "Your licence has been issued." : status === "needs_review" ? "We received your payment but need to verify it manually. Nothing more is required from you."
          : "This usually takes a few seconds. Refresh this page, or check your purchases."}
      </p>
      <div className="mt-6 flex justify-center gap-4 text-sm">
        <Link className="text-accent" href="/buyer/downloads">Downloads</Link><Link className="text-accent" href="/buyer/purchases">Purchases</Link>
      </div>
    </div>
  );
}
