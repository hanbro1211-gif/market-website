import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Audit log" };
type Entry = { id: number; actor_email: string | null; action: string; target_type: string | null; target_id: string | null; details: Record<string, unknown>; created_at: string };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  await requireRole(["admin"]);
  const page = Math.max(1, Math.min(1000, Number.parseInt((await searchParams).page ?? "1", 10) || 1));
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("admin_list_audit", { p_offset: (page - 1) * 100 });
  const entries = (data ?? []) as Entry[];
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">Audit log</h1>
      {error && <p role="alert" className="text-red-700">The log could not be loaded.</p>}
      {!error && !entries.length && <p className="text-sm text-navy-500">No staff actions recorded yet.</p>}
      <ul className="divide-y divide-line text-sm">{entries.map((e) => <li key={e.id} className="py-2">
        <p><span className="font-medium">{e.action}</span> · {e.target_type} <span className="break-all font-mono text-xs">{e.target_id}</span></p>
        <p className="text-navy-500">{new Date(e.created_at).toLocaleString("en-GB", { timeZone: "Asia/Karachi" })} · {e.actor_email ?? "system"}</p>
        {Object.keys(e.details ?? {}).length > 0 && <p className="break-all text-xs text-navy-500">{JSON.stringify(e.details)}</p>}
      </li>)}</ul>
      <div className="mt-6 flex gap-4 text-sm text-accent">{page > 1 && <Link href={`?page=${page - 1}`}>← Newer</Link>}{entries.length === 100 && <Link href={`?page=${page + 1}`}>Older →</Link>}</div>
    </div>
  );
}
