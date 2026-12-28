import Link from "next/link";
import { formatDuration, mediaUrl } from "@/lib/marketplace/media";
import type { AssetCardData } from "@/lib/marketplace/types";

export function AssetCard({ asset }: { asset: AssetCardData }) {
  const src = mediaUrl(asset.thumb_key);
  const duration = formatDuration(asset.duration_seconds);
  return (
    <Link href={`/asset/${asset.id}`} className="group block min-w-0">
      <div className="relative aspect-[4/3] overflow-hidden rounded-lg bg-gray-100 sm:rounded-md">
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={src} alt={asset.title} loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
        ) : (
          <div className="grid h-full place-items-center px-2 text-center text-xs text-navy-500">Preview unavailable</div>
        )}
        <span className="absolute left-2 top-2 rounded bg-white/90 px-1.5 py-0.5 text-[11px] font-medium capitalize text-navy-900">{asset.media_type}</span>
        {duration && <span className="absolute bottom-2 right-2 rounded bg-navy-950/80 px-1.5 py-0.5 text-[11px] text-white">{duration}</span>}
      </div>
      <p className="mt-2 line-clamp-2 text-[13px] font-medium leading-5 text-navy-950 sm:line-clamp-1 sm:text-sm">{asset.title}</p>
      {asset.contributor_name && <p className="mt-0.5 truncate text-xs text-navy-500">{asset.contributor_name}</p>}
    </Link>
  );
}

export function AssetGrid({ assets }: { assets: AssetCardData[] }) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-5 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
      {assets.map((a) => <li key={a.id} className="min-w-0"><AssetCard asset={a} /></li>)}
    </ul>
  );
}

export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <div className="rounded-lg border border-dashed border-line px-5 py-10 text-center sm:px-6 sm:py-14">
      <p className="font-medium text-navy-950">{title}</p>
      {body && <p className="mt-1 text-sm text-navy-500">{body}</p>}
    </div>
  );
}
