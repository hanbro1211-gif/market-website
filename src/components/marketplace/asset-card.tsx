import Link from "next/link";
import { formatDuration, mediaUrl } from "@/lib/marketplace/media";
import type { AssetCardData } from "@/lib/marketplace/types";

export function AssetCard({ asset }: { asset: AssetCardData }) {
  const src = mediaUrl(asset.thumb_key);
  const duration = formatDuration(asset.duration_seconds);
  return (
    <Link href={`/asset/${asset.id}`} className="group block">
      <div className="relative aspect-[4/3] overflow-hidden rounded-md bg-gray-100">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={asset.title} loading="lazy" decoding="async" className="h-full w-full object-cover transition-opacity group-hover:opacity-90" />
        ) : (
          <div className="grid h-full place-items-center text-xs text-navy-500">Preview unavailable</div>
        )}
        <span className="absolute left-2 top-2 rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-medium capitalize text-navy-900">{asset.media_type}</span>
        {duration && <span className="absolute bottom-2 right-2 rounded bg-navy-950/80 px-1.5 py-0.5 text-[11px] text-white">{duration}</span>}
      </div>
      <p className="mt-2 line-clamp-1 text-sm font-medium text-navy-950">{asset.title}</p>
      {asset.contributor_name && <p className="text-xs text-navy-500">{asset.contributor_name}</p>}
    </Link>
  );
}

export function AssetGrid({ assets }: { assets: AssetCardData[] }) {
  return (
    <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
      {assets.map((a) => <li key={a.id}><AssetCard asset={a} /></li>)}
    </ul>
  );
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <div className="rounded-md border border-dashed border-line px-6 py-14 text-center">
      <p className="font-medium text-navy-950">{title}</p>
      {body && <p className="mt-1 text-sm text-navy-500">{body}</p>}
    </div>
  );
}
