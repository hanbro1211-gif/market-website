import { AssetGrid, EmptyState } from "@/components/marketplace/asset-card";
import { listFavorites } from "@/lib/marketplace/queries";

export const metadata = { title: "Favorites" };

export default async function FavoritesPage() {
  const assets = await listFavorites();
  return (
    <div>
      <h1 className="mb-6 text-2xl font-semibold">Favorites</h1>
      {assets.length ? <AssetGrid assets={assets} /> : <EmptyState title="No favorites yet" body="Use “Add to favorites” on any asset page." />}
    </div>
  );
}
