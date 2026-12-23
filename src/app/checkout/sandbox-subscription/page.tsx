import { notFound } from "next/navigation";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { completeSandboxSubscription } from "@/app/commerce-actions";
import { sandboxEnabled } from "@/lib/payments/sandbox";

export const metadata = { title: "Sandbox subscription", robots: { index: false } };

export default async function SandboxSubscription({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  if (!sandboxEnabled()) notFound();
  const plan = z.string().regex(/^[a-z0-9_-]{1,60}$/).safeParse((await searchParams).plan);
  if (!plan.success) notFound();
  return (
    <div className="mx-auto max-w-md px-4 py-20 text-center">
      <p className="rounded bg-amber-100 px-3 py-1 text-xs font-medium text-amber-900">SANDBOX — NO REAL PAYMENT</p>
      <h1 className="mt-4 text-xl font-semibold">Subscribe to {plan.data}</h1>
      <form action={completeSandboxSubscription.bind(null, plan.data)} className="mt-6"><Button type="submit">Simulate subscription start</Button></form>
    </div>
  );
}
