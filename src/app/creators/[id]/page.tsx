import { notFound } from "next/navigation";
import { z } from "zod";
import { BrowseView } from "@/components/marketplace/browse-view";
import { getContributor } from "@/lib/marketplace/queries";
import { parseSearchParams } from "@/lib/marketplace/search-params";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function CreatorPage({ params, searchParams }: Props) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const creator = await getContributor(id);
  if (!creator) notFound();
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold">{creator.display_name}</h1>
      <p className="mt-1 text-sm text-navy-500">{creator.asset_count} published assets</p>
      {creator.bio && <p className="mt-3 max-w-2xl text-sm text-navy-700">{creator.bio}</p>}
      <div className="mt-8"><BrowseView params={parseSearchParams(await searchParams)} basePath={`/creators/${id}`} contributor={id} /></div>
    </div>
  );
}
