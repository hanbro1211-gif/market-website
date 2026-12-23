import Link from "next/link";
import { ContributorShell } from "@/components/contributor/shell";
import { StatusBadge } from "@/components/contributor/status-badge";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { stagingPreviewUrl } from "@/lib/storage/preview-url";
import { formatBytes } from "@/lib/uploads/config";

export const metadata = { title: "My assets" };
const FILTERS = ["all", "uploading", "in_review", "approved", "rejected"] as const;

export default async function AssetsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { user } = await requireRole(["contributor"]);
  const { status } = await searchParams;
  const filter = FILTERS.find((f) => f === status) ?? "all";
  const supabase = await createClient();

  let q = supabase.from("assets")
    .select("id, media_type, original_filename, file_size_bytes, status, processing_status, created_at, asset_metadata(title), asset_previews(kind, storage_key)")
    .eq("contributor_id", user.id).order("created_at", { ascending: false }).limit(48);
  if (filter !== "all") q = q.eq("status", filter);
  const { data } = await q;

  type Row = { id: string; media_type: string; original_filename: string; file_size_bytes: number; status: string; processing_status: string;
    asset_metadata: { title: string } | { title: string }[] | null; asset_previews: { kind: string; storage_key: string }[] | null };
  const rows = (data ?? []) as unknown as Row[];
  const thumbs = await Promise.all(rows.map((r) => stagingPreviewUrl(r.asset_previews?.find((p) => p.kind === "thumbnail")?.storage_key)));

  return (
    <ContributorShell>
      <h1 className="mb-4 text-2xl font-semibold">My assets</h1>
      <nav aria-label="Filter" className="mb-6 flex flex-wrap gap-2 text-sm">
        {FILTERS.map((f) => <Link key={f} href={f === "all" ? "/contributor/assets" : `/contributor/assets?status=${f}`}
          className={`rounded-full border px-3 py-1 ${f === filter ? "border-navy-950 bg-navy-950 text-white" : "border-line"}`}>{f === "all" ? "All" : f.replace("_", " ")}</Link>)}
      </nav>
      {rows.length === 0 ? <p className="rounded-md border border-dashed border-line p-10 text-center text-sm text-navy-500">No assets here yet.</p> : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {rows.map((r, i) => {
            const meta = Array.isArray(r.asset_metadata) ? r.asset_metadata[0] : r.asset_metadata;
            return (
              <li key={r.id}><Link href={`/contributor/assets/${r.id}`} className="flex items-center gap-4 p-3 hover:bg-gray-50">
                <div className="h-14 w-20 shrink-0 overflow-hidden rounded bg-gray-100">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {thumbs[i] && <img src={thumbs[i]!} alt="" loading="lazy" className="h-full w-full object-cover" />}
                </div>
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{meta?.title ?? r.original_filename}</p>
                  <p className="truncate text-xs text-navy-500">{r.original_filename} · {formatBytes(Number(r.file_size_bytes))} · {r.media_type}</p></div>
                <div className="flex flex-col items-end gap-1"><StatusBadge value={r.status} />{r.status === "uploading" && <StatusBadge value={r.processing_status} />}</div>
              </Link></li>
            );
          })}
        </ul>
      )}
    </ContributorShell>
  );
}
