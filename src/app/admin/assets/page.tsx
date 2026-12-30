import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Flash } from "@/components/flash";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { setPublication } from "./actions";

export const metadata = { title: "Published assets" };

export default async function AssetsAdminPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
  await requireRole(["admin"]);
  const { error, notice } = await searchParams;
  const supabase = await createClient();
  const list = await supabase.from("assets").select("id, media_type, status, original_filename, asset_metadata(title)")
    .in("status", ["approved", "suspended"]).order("published_at", { ascending: false }).limit(200);
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h1 className="mb-2 text-2xl font-semibold">Published assets and takedowns</h1>
      <p className="mb-6 text-sm text-navy-500">A takedown hides an asset and blocks further downloads. Nothing is deleted.</p>
      <Flash error={list.error ? "Assets could not be loaded." : error} notice={notice} />
      {!list.error && !list.data?.length && <p className="text-sm text-navy-500">Nothing is published yet.</p>}
      <ul className="divide-y divide-line">{(list.data ?? []).map((a) => {
        const meta = Array.isArray(a.asset_metadata) ? a.asset_metadata[0] : a.asset_metadata;
        const down = a.status === "suspended";
        return (
          <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span><Link className="text-accent" href={`/asset/${a.id}`}>{meta?.title ?? a.original_filename}</Link> · {a.media_type} · {down ? "taken down" : "published"}</span>
            <form action={setPublication.bind(null, a.id, down ? "restore" : "suspend")} className="flex gap-2">
              <input name="reason" required minLength={3} maxLength={500} placeholder="Reason" aria-label="Reason" className="h-9 rounded-md border border-line px-2" />
              <Button size="sm" variant="outline" type="submit">{down ? "Restore" : "Take down"}</Button>
            </form>
          </li>
        );
      })}</ul>
    </div>
  );
}
