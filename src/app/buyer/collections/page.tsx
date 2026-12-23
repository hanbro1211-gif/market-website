import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { EmptyState } from "@/components/marketplace/asset-card";
import { createCollection } from "@/app/marketplace-actions";
import { listCollections } from "@/lib/marketplace/queries";

export const metadata = { title: "Collections" };

export default async function CollectionsPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ error }, collections] = await Promise.all([searchParams, listCollections()]);
  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold">Collections</h1>
      <form action={createCollection} className="mb-8 flex max-w-md items-end gap-2">
        <div className="flex-1"><Field id="name" label="New collection" maxLength={80} required /></div>
        <Button type="submit">Create</Button>
      </form>
      {error && <p role="alert" className="mb-4 text-sm text-red-600">{error.slice(0, 200)}</p>}
      {collections.length ? (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {collections.map((c) => (
            <li key={c.id}><Link href={`/buyer/collections/${c.id}`} className="block rounded-md border border-line p-4 hover:border-navy-500">
              <p className="font-medium">{c.name}</p><p className="text-xs text-navy-500">{c.count} asset{c.count === 1 ? "" : "s"}</p>
            </Link></li>
          ))}
        </ul>
      ) : <EmptyState title="No collections yet" body="Create one above, then add assets from their pages." />}
    </div>
  );
}
