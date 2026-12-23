import { notFound } from "next/navigation";
import { BrowseView } from "@/components/marketplace/browse-view";
import { getCategories } from "@/lib/marketplace/queries";
import { parseSearchParams } from "@/lib/marketplace/search-params";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const cat = (await getCategories()).find((c) => c.slug === slug);
  return { title: cat ? `${cat.name} stock media` : "Category" };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const cat = (await getCategories()).find((c) => c.slug === slug);
  if (!cat) notFound();
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">{cat.name}</h1>
      <BrowseView params={parseSearchParams(await searchParams)} basePath={`/category/${slug}`} category={slug} />
    </div>
  );
}
