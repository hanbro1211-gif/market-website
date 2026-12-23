import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AssetGrid } from "@/components/marketplace/asset-card";
import { LicensePanel } from "@/components/marketplace/license-panel";
import { createClient } from "@/lib/supabase/server";
import { BuyerActions } from "@/components/marketplace/buyer-actions";
import { getAssetDetail, getBuyerAssetState, searchAssets } from "@/lib/marketplace/queries";
import { formatDuration, megapixels, mediaUrl } from "@/lib/marketplace/media";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return { title: "Asset" };
  const a = await getAssetDetail(id);
  return a ? { title: a.title, description: a.description?.slice(0, 160) } : { title: "Asset" };
}

export default async function AssetPage({ params }: Props) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const asset = await getAssetDetail(id);
  if (!asset) notFound();

  const user = (await (await createClient()).auth.getUser()).data.user;
  const [state, relatedAll] = await Promise.all([
    getBuyerAssetState(id),
    asset.category ? searchAssets({ category: asset.category.slug, sort: "newest", limit: 9 }) : Promise.resolve({ rows: [], total: 0 }),
  ]);
  const related = relatedAll.rows.filter((r) => r.id !== id).slice(0, 8);

  const image = mediaUrl(asset.previews.preview_image?.key ?? asset.previews.thumbnail?.key);
  const video = mediaUrl(asset.previews.preview_video?.key);
  const mp = megapixels(asset.width, asset.height);
  const duration = formatDuration(asset.duration_seconds);

  const rows: [string, string | null][] = [
    ["Type", asset.media_type],
    ["Dimensions", asset.width && asset.height ? `${asset.width} × ${asset.height} px${mp ? ` (${mp} MP)` : ""}` : null],
    ["Duration", duration],
    ["Frame rate", asset.frame_rate ? `${asset.frame_rate} fps` : null],
    ["Orientation", asset.orientation],
    ["AI-generated", asset.ai_generated ? "Yes — disclosed by contributor" : "No"],
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      {asset.status !== "approved" && (
        <p role="status" className="mb-6 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          This asset is not public (status: {asset.status}). Only its owner and staff can see this page.
        </p>
      )}
      <div className="grid gap-10 lg:grid-cols-[1fr_360px]">
        <div>
          <div className="overflow-hidden rounded-md bg-gray-100">
            {video ? (
              <video controls preload="metadata" poster={image ?? undefined} src={video} controlsList="nodownload" className="w-full bg-black" />
            ) : image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} alt={asset.title} decoding="async" className="mx-auto max-h-[75vh] w-full object-contain" />
            ) : (
              <div className="grid aspect-[4/3] place-items-center text-sm text-navy-500">Preview unavailable</div>
            )}
          </div>
          <p className="mt-2 text-xs text-navy-500">Previews are low-resolution. Original files are only available after a valid licence purchase.</p>
        </div>

        <aside className="space-y-6">
          <div>
            <h1 className="text-2xl font-semibold">{asset.title}</h1>
            {asset.contributor && <p className="mt-1 text-sm text-navy-500">by <Link className="text-accent" href={`/creators/${asset.contributor.id}`}>{asset.contributor.name}</Link></p>}
          </div>
          {asset.description && <p className="text-sm text-navy-700">{asset.description}</p>}

          <BuyerActions assetId={id} state={state} />

          <LicensePanel assetId={id} ownAsset={asset.contributor?.id === user?.id} />

          <dl className="divide-y divide-line text-sm">
            {rows.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex justify-between py-2"><dt className="text-navy-500">{k}</dt><dd className="capitalize text-navy-900">{v}</dd></div>
            ))}
          </dl>

          {(asset.category || asset.secondary_category) && (
            <p className="text-sm text-navy-500">Categories:{" "}
              {[asset.category, asset.secondary_category].filter(Boolean).map((c) => <Link key={c!.slug} href={`/category/${c!.slug}`} className="mr-2 text-accent">{c!.name}</Link>)}
            </p>
          )}
          {asset.keywords.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {asset.keywords.map((k) => <li key={k}><Link href={`/search?q=${encodeURIComponent(k)}`} className="rounded-full border border-line px-3 py-1 text-xs text-navy-700 hover:border-navy-500">{k}</Link></li>)}
            </ul>
          )}
        </aside>
      </div>

      {related.length > 0 && (
        <section className="mt-16">
          <h2 className="mb-6 text-xl font-semibold">Related assets</h2>
          <AssetGrid assets={related} />
        </section>
      )}
    </div>
  );
}
