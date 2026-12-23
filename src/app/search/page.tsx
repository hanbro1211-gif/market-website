import { BrowseView } from "@/components/marketplace/browse-view";
import { parseSearchParams } from "@/lib/marketplace/search-params";

export async function generateMetadata({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const p = parseSearchParams(await searchParams);
  return { title: p.q ? `“${p.q}” stock media` : "Search", robots: { index: false } };
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = parseSearchParams(await searchParams);
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">{params.q ? `Results for “${params.q}”` : "Browse all assets"}</h1>
      <BrowseView params={params} basePath="/search" logQuery />
    </div>
  );
}
