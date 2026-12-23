import Link from "next/link";
import { cn } from "@/lib/utils";
import { buttonVariants } from "@/components/ui/button";
import { PAGE_SIZE, buildQuery, type BrowseParams } from "@/lib/marketplace/search-params";
import { logSearch, searchAssets } from "@/lib/marketplace/queries";
import { AssetGrid, EmptyState } from "./asset-card";

const sel = "h-10 w-full rounded-md border border-line bg-white px-2 text-sm";

export async function BrowseView({ params, basePath, category, contributor, logQuery = false }: {
  params: BrowseParams; basePath: string; category?: string; contributor?: string; logQuery?: boolean;
}) {
  const { rows, total, status } = await searchAssets({ ...params, category, contributor });
  if (status === "ready" && logQuery && params.q && params.page === 1) await logSearch(params.q, total);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div>
      <form action={basePath} method="get" className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-6">
        <div className="col-span-2 md:col-span-2">
          <label htmlFor="f-q" className="mb-1 block text-xs text-navy-500">Keywords</label>
          <input id="f-q" name="q" defaultValue={params.q} maxLength={100} className={sel} />
        </div>
        <div>
          <label htmlFor="f-type" className="mb-1 block text-xs text-navy-500">Media type</label>
          <select id="f-type" name="type" defaultValue={params.type ?? ""} className={sel}>
            <option value="">All</option><option value="image">Images</option><option value="video">Video</option>
            <option value="vector">Vectors</option><option value="illustration">Illustrations</option>
          </select>
        </div>
        <div>
          <label htmlFor="f-or" className="mb-1 block text-xs text-navy-500">Orientation</label>
          <select id="f-or" name="orientation" defaultValue={params.orientation ?? ""} className={sel}>
            <option value="">Any</option><option value="horizontal">Horizontal</option>
            <option value="vertical">Vertical</option><option value="square">Square</option>
          </select>
        </div>
        <div>
          <label htmlFor="f-w" className="mb-1 block text-xs text-navy-500">Min. width</label>
          <select id="f-w" name="minWidth" defaultValue={params.minWidth ? String(params.minWidth) : ""} className={sel}>
            <option value="">Any</option><option value="1920">1920 px+</option><option value="3840">3840 px+ (4K)</option>
          </select>
        </div>
        <div>
          <label htmlFor="f-d" className="mb-1 block text-xs text-navy-500">Max. video length</label>
          <select id="f-d" name="maxDuration" defaultValue={params.maxDuration ? String(params.maxDuration) : ""} className={sel}>
            <option value="">Any</option><option value="15">15 s</option><option value="30">30 s</option><option value="60">60 s</option>
          </select>
        </div>
        <div>
          <label htmlFor="f-s" className="mb-1 block text-xs text-navy-500">Sort</label>
          <select id="f-s" name="sort" defaultValue={params.sort} className={sel}>
            <option value="relevance">Relevance</option><option value="newest">Newest</option>
          </select>
        </div>
        <div className="flex items-end"><button className={cn(buttonVariants(), "w-full")}>Apply</button></div>
      </form>

      {status === "ready" && <p className="mb-4 text-sm text-navy-500" aria-live="polite">{total.toLocaleString("en")} result{total === 1 ? "" : "s"}</p>}
      {status !== "ready" ? <EmptyState title="Search is temporarily unavailable" body="Please try again shortly." /> : rows.length ? <AssetGrid assets={rows} /> : (
        <EmptyState title="No assets found" body="Try different keywords or remove some filters. The catalogue only lists approved, licensed assets." />
      )}

      {status === "ready" && pages > 1 && (
        <nav aria-label="Pagination" className="mt-8 flex items-center justify-between text-sm">
          {params.page > 1 ? <Link className={cn(buttonVariants({ variant: "outline", size: "sm" }))} href={`${basePath}${buildQuery(params, { page: params.page - 1 })}`}>Previous</Link> : <span />}
          <span className="text-navy-500">Page {params.page} of {pages}</span>
          {params.page < pages ? <Link className={cn(buttonVariants({ variant: "outline", size: "sm" }))} href={`${basePath}${buildQuery(params, { page: params.page + 1 })}`}>Next</Link> : <span />}
        </nav>
      )}
    </div>
  );
}
