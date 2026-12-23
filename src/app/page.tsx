import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SearchBar } from "@/components/marketplace/search-bar";
import { AssetGrid, EmptyState } from "@/components/marketplace/asset-card";
import { getCategories, getFeaturedContributors, getTrendingSearches, isConfigured, searchAssets, type SearchResult } from "@/lib/marketplace/queries";

async function safe<T>(work: Promise<T>, fallback: T, failed: { value: boolean }): Promise<T> {
  try {
    return await work;
  } catch (err) {
    unstable_rethrow(err); // let Next.js internal signals (dynamic rendering, redirects) through
    console.error("Homepage data failed to load:", err);
    failed.value = true;
    return fallback;
  }
}

export default async function HomePage() {
  const configured = isConfigured();
  const failed = { value: false };
  const emptySearch: SearchResult = { rows: [], total: 0, status: "unavailable" };
  const [categories, trending, contributors, newest, newestVideo] = await Promise.all([
    safe(getCategories(), [], failed),
    safe(getTrendingSearches(), [], failed),
    safe(getFeaturedContributors(), [], failed),
    safe(searchAssets({ sort: "newest", limit: 8 }), emptySearch, failed),
    safe(searchAssets({ sort: "newest", type: "video", limit: 4 }), emptySearch, failed),
  ]);

  return (
    <>
      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 sm:py-24">
        <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">Licensed images, video and vectors from creators worldwide.</h1>
        <div className="mt-8 max-w-2xl"><SearchBar large /></div>
        {trending.length > 0 && (
          <p className="mt-4 text-sm text-navy-500">Trending:{" "}
            {trending.map((t) => <Link key={t} href={`/search?q=${encodeURIComponent(t)}`} className="mr-3 text-navy-900 underline-offset-2 hover:underline">{t}</Link>)}
          </p>
        )}
        {configured && (failed.value || newest.status === "unavailable" || newestVideo.status === "unavailable") && (
          <p role="alert" className="mt-8 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-900">
            The media catalogue is temporarily unavailable. Please check back shortly.
          </p>
        )}
        {!configured && (
          <p role="status" className="mt-8 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Supabase is not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (see .env.example).
          </p>
        )}
      </section>

      <section id="categories" className="mx-auto max-w-7xl px-4 sm:px-6">
        <h2 className="mb-6 text-xl font-semibold">Browse categories</h2>
        <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {categories.map((c) => (
            <li key={c.slug}><Link href={`/category/${c.slug}`} className="block rounded-md border border-line px-4 py-6 text-sm text-navy-900 hover:border-navy-500">{c.name}</Link></li>
          ))}
        </ul>
      </section>

      <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
        <div className="mb-6 flex items-end justify-between"><h2 className="text-xl font-semibold">Newly approved</h2><Link href="/search?sort=newest" className="text-sm text-accent">View all</Link></div>
        {newest.status !== "ready" ? <EmptyState title="Catalogue unavailable" body="Please check back shortly." /> : newest.rows.length ? <AssetGrid assets={newest.rows} /> : <EmptyState title="No assets published yet" body="Approved contributor uploads will appear here." />}
      </section>

      {newestVideo.rows.length > 0 && (
        <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
          <div className="mb-6 flex items-end justify-between"><h2 className="text-xl font-semibold">New video</h2><Link href="/search?type=video&sort=newest" className="text-sm text-accent">View all</Link></div>
          <AssetGrid assets={newestVideo.rows} />
        </section>
      )}

      {contributors.length > 0 && (
        <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
          <h2 className="mb-6 text-xl font-semibold">Featured contributors</h2>
          <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
            {contributors.map((c) => (
              <li key={c.id}><Link href={`/creators/${c.id}`} className="block rounded-md border border-line p-4 hover:border-navy-500">
                <p className="truncate text-sm font-medium">{c.display_name}</p><p className="text-xs text-navy-500">{c.asset_count} assets</p>
              </Link></li>
            ))}
          </ul>
        </section>
      )}

      <section id="pricing" className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
        <div className="rounded-md border border-line p-8">
          <h2 className="text-xl font-semibold">Licensing &amp; pricing</h2>
          <p className="mt-2 max-w-2xl text-sm text-navy-500">Standard, Extended and Editorial licences are planned. Checkout, subscriptions and prices are not available yet.</p>
          <Link href="/pricing" className={cn(buttonVariants({ variant: "outline" }), "mt-4")}>Learn more</Link>
        </div>
      </section>

      <section className="mx-auto mt-16 max-w-7xl px-4 sm:px-6">
        <div className="rounded-md bg-navy-950 p-8 text-white">
          <h2 className="text-xl font-semibold">Sell your work</h2>
          <p className="mt-2 max-w-2xl text-sm text-gray-300">Create an account, then apply to become a contributor from your dashboard.</p>
          <Link href="/signup?contributor=1" className={cn(buttonVariants({ variant: "outline" }), "mt-4")}>Get started</Link>
        </div>
      </section>
    </>
  );
}
