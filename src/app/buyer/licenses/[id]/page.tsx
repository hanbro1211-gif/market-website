import { notFound } from "next/navigation";
import { z } from "zod";
import { PrintButton } from "@/components/print-button";
import { createClient } from "@/lib/supabase/server";
import { BRAND } from "@/components/layout/site-header";

export const metadata = { title: "Licence certificate" };

export default async function CertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: l } = await supabase.from("licenses").select("id, buyer_id, asset_id, certificate_no, terms_snapshot, asset_title_snapshot, status, issued_at, revoked_at, license_types(name)").eq("id", id).maybeSingle();
  if (!l || l.buyer_id !== user?.id) notFound();
  const lt = Array.isArray(l.license_types) ? l.license_types[0] : l.license_types;
  return (
    <article className="mx-auto max-w-2xl rounded-md border border-line p-8">
      <p className="text-xs uppercase tracking-wide text-navy-500">{BRAND} licence certificate</p>
      <h1 className="mt-2 text-2xl font-semibold">{l.asset_title_snapshot}</h1>
      {l.status === "revoked" && <p role="alert" className="mt-3 rounded bg-red-50 p-2 text-sm text-red-800">This licence was revoked on {new Date(l.revoked_at as string).toLocaleDateString("en")}.</p>}
      <dl className="mt-6 grid grid-cols-[140px_1fr] gap-y-2 text-sm">
        <dt className="text-navy-500">Certificate no.</dt><dd className="font-mono">{l.certificate_no}</dd>
        <dt className="text-navy-500">Licence type</dt><dd>{lt?.name}</dd>
        <dt className="text-navy-500">Licensee</dt><dd>{user?.email}</dd>
        <dt className="text-navy-500">Issued</dt><dd>{new Date(l.issued_at).toLocaleDateString("en")}</dd>
        <dt className="text-navy-500">Asset ID</dt><dd className="font-mono text-xs">{l.asset_id}</dd>
      </dl>
      <h2 className="mt-6 text-sm font-medium">Terms at time of purchase</h2>
      <p className="mt-1 text-sm text-navy-700">{l.terms_snapshot}</p>
      <div className="mt-6"><PrintButton /></div>
    </article>
  );
}
