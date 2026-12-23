import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { redeemWithCredits, startCheckout } from "@/app/commerce-actions";
import { formatMoney } from "@/lib/payments/money";
import { paymentsConfigured, isSandbox } from "@/lib/payments/provider";
import { createClient } from "@/lib/supabase/server";
import { getCurrency } from "@/lib/marketplace/queries";

interface Option { code: string; name: string; summary: string; price_minor: number; credit_cost: number | null; owned: boolean }

export async function LicensePanel({ assetId, ownAsset }: { assetId: string; ownAsset: boolean }) {
  const supabase = await createClient();
  const [{ data: { user } }, { data: opts }] = await Promise.all([supabase.auth.getUser(), supabase.rpc("get_license_options", { p_asset: assetId })]);
  const options = (opts ?? []) as Option[];
  const currency = await getCurrency();
  const credits = user ? ((await supabase.rpc("credit_balance")).data as number | null) ?? 0 : 0;
  const idem = randomUUID(); // same value on a double-click => one purchase

  return (
    <div className="rounded-md border border-line p-4 text-sm">
      <h2 className="font-medium">Licensing</h2>
      {ownAsset ? <p className="mt-2 text-navy-500">This is your own asset.</p>
        : options.length === 0 ? <p className="mt-2 text-navy-500">No licence options are available for this asset yet.</p> : (
        <ul className="mt-3 space-y-4">
          {options.map((o) => (
            <li key={o.code} className="rounded-md border border-line p-3">
              <div className="flex items-baseline justify-between"><span className="font-medium">{o.name}</span><span className="font-semibold">{formatMoney(o.price_minor, currency)}</span></div>
              <p className="mt-1 text-xs text-navy-500">{o.summary}</p>
              {o.owned ? <p className="mt-2 text-green-700">You hold this licence. <Link className="underline" href="/buyer/downloads">Download</Link></p>
                : !user ? <Link className="mt-2 inline-block text-accent" href={`/login?next=/asset/${assetId}`}>Log in to buy</Link>
                : (
                <div className="mt-3 space-y-2">
                  {paymentsConfigured() ? (
                    <form action={startCheckout.bind(null, assetId)} className="flex gap-2">
                      <input type="hidden" name="license" value={o.code} /><input type="hidden" name="idem" value={idem} />
                      <label className="sr-only" htmlFor={`code-${o.code}`}>Discount code</label>
                      <input id={`code-${o.code}`} name="code" placeholder="Discount code" maxLength={40} className="h-9 w-32 rounded-md border border-line px-2 text-xs" />
                      <Button size="sm" type="submit">Buy</Button>
                    </form>
                  ) : <p className="text-xs text-navy-500">Card payments are not available yet.</p>}
                  {o.credit_cost && credits >= o.credit_cost && (
                    <form action={redeemWithCredits.bind(null, assetId)}>
                      <input type="hidden" name="license" value={o.code} /><input type="hidden" name="idem" value={`c-${idem}`} />
                      <Button size="sm" variant="outline" type="submit">Use {o.credit_cost} credit{o.credit_cost === 1 ? "" : "s"} ({credits} available)</Button>
                    </form>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {isSandbox() && <p className="mt-3 text-xs text-amber-800">Sandbox mode: no real payments.</p>}
      <p className="mt-3 text-xs text-navy-500">Licence terms are drafts pending legal review.</p>
    </div>
  );
}
