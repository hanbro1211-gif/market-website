import Link from "next/link";
import { Flash } from "@/components/flash";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Downloads" };
type Row = { id: string; certificate_no: string; asset_title_snapshot: string; status: string; issued_at: string; license_types: { name: string } | { name: string }[] | null };

export default async function DownloadsPage({ searchParams }: { searchParams: Promise<{ new?: string; error?: string }> }) {
  const { new: isNew, error } = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("licenses").select("id, certificate_no, asset_title_snapshot, status, issued_at, license_types(name)").order("issued_at", { ascending: false }).limit(200);
  const rows = (data ?? []) as unknown as Row[];
  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold">Downloads</h1>
      <Flash error={error} notice={isNew ? "Licence issued. You can download your file below." : undefined} />
      {rows.length === 0 ? <p className="rounded-md border border-dashed border-line p-10 text-center text-sm text-navy-500">No licences yet.</p> : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {rows.map((l) => {
            const lt = Array.isArray(l.license_types) ? l.license_types[0] : l.license_types;
            return (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <div><p className="font-medium">{l.asset_title_snapshot}</p><p className="text-xs text-navy-500">{lt?.name} · {l.certificate_no} · {new Date(l.issued_at).toLocaleDateString("en")}</p></div>
                <div className="flex items-center gap-4">
                  <Link href={`/buyer/licenses/${l.id}`} className="text-accent">Certificate</Link>
                  {l.status === "active" ? <a href={`/api/download/${l.id}`} className="rounded-md bg-navy-950 px-3 py-1.5 text-white hover:bg-navy-700">Download original</a>
                    : <span className="text-xs text-red-700">Revoked</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-4 text-xs text-navy-500">Download links are generated for each click and expire within minutes. Up to 20 downloads per licence per day.</p>
    </div>
  );
}
