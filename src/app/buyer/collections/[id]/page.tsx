import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { AssetCard, EmptyState } from "@/components/marketplace/asset-card";
import { deleteCollection, removeFromCollection } from "@/app/marketplace-actions";
import { getCollection } from "@/lib/marketplace/queries";

export default async function CollectionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const col = await getCollection(id);
  if (!col) notFound();
  return (
    <div>
      <p className="mb-2 text-sm"><Link className="text-accent" href="/buyer/collections">← Collections</Link></p>
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{col.name}</h1>
        <form action={deleteCollection.bind(null, id)}><Button variant="outline" size="sm" type="submit">Delete collection</Button></form>
      </div>
      {col.assets.length ? (
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
          {col.assets.map((a) => (
            <li key={a.id}>
              <AssetCard asset={a} />
              <form action={removeFromCollection.bind(null, id, a.id)} className="mt-1"><button className="text-xs text-navy-500 hover:text-red-600">Remove</button></form>
            </li>
          ))}
        </ul>
      ) : <EmptyState title="This collection is empty" body="Add assets from their pages." />}
    </div>
  );
}
