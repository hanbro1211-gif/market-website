import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { paymentsConfigured, isSandbox } from "@/lib/payments/provider";
import { workerStatus } from "@/lib/admin/worker-status";
import { formatBytes } from "@/lib/uploads/config";

export const metadata = { title: "System health" };
export const dynamic = "force-dynamic";

export default async function HealthPage() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_overview");
  const o = (data ?? {}) as Record<string, unknown>;
  const byStatus = Object.entries((o.assets_by_status ?? {}) as Record<string, number>).map(([k, v]) => `${k}: ${v}`).join(", ") || "none";
  // Presence checks only; values are never read into the page.
  const setup: [string, boolean, string][] = [
    ["Server key (previews and downloads)", Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY), "Add SUPABASE_SERVICE_ROLE_KEY to the production environment"],
    ["Payments", paymentsConfigured() && !isSandbox(), "No live payment provider is connected"],
    ["Email", Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM), "Set RESEND_API_KEY and EMAIL_FROM"],
  ];
  const rows: [string, string][] = [
    ["Users", String(o.users ?? 0)], ["Contributors", String(o.contributors ?? 0)], ["Assets", byStatus],
    ["Waiting for processing", String(o.processing_waiting ?? 0)], ["Failed processing", String(o.processing_failed ?? 0)],
    ["Paid orders (30 days)", String(o.paid_orders_30d ?? 0)], ["Downloads (30 days)", String(o.downloads_30d ?? 0)], ["Searches (30 days)", String(o.searches_30d ?? 0)],
    ["Open support messages", String(o.open_support ?? 0)], ["Open refunds", String(o.open_refunds ?? 0)], ["Open payouts", String(o.open_payouts ?? 0)],
    ["Original files stored", `${formatBytes(Number(o.originals_bytes ?? 0))} of 600 MB`],
  ];
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">System health and analytics</h1>
      {error && <p role="alert" className="mb-4 text-red-700">Figures could not be loaded.</p>}
      {!error && <p role="status" className="mb-6 rounded-md border border-line p-4 text-sm">{workerStatus(o.worker_last_seen as string | null)}</p>}
      <h2 className="mb-2 font-medium">Setup</h2>
      <ul className="mb-8 divide-y divide-line rounded-md border border-line text-sm">
        {setup.map(([k, ok, hint]) => <li key={k} className="flex justify-between gap-4 p-3"><span>{k}</span><span className={ok ? "text-green-700" : "text-red-700"}>{ok ? "Configured" : hint}</span></li>)}
      </ul>
      {!error && <><h2 className="mb-2 font-medium">Activity</h2>
        <dl className="divide-y divide-line rounded-md border border-line text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-4 p-3"><dt>{k}</dt><dd className="text-right">{v}</dd></div>)}</dl></>}
    </div>
  );
}
