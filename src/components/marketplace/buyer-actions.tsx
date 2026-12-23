import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { addToCollection, toggleFavorite } from "@/app/marketplace-actions";

type State = { favorited: boolean; collections: { id: string; name: string; has: boolean }[] } | null;

export function BuyerActions({ assetId, state }: { assetId: string; state: State }) {
  if (!state) {
    return <Link href={`/login?next=/asset/${assetId}`} className={cn(buttonVariants({ variant: "outline" }))}>Log in to save or collect</Link>;
  }
  const available = state.collections.filter((c) => !c.has);
  return (
    <div className="space-y-3">
      <form action={toggleFavorite.bind(null, assetId)}>
        <Button variant="outline" type="submit" aria-pressed={state.favorited}>{state.favorited ? "★ Remove from favorites" : "☆ Add to favorites"}</Button>
      </form>
      {available.length ? (
        <form action={addToCollection.bind(null, assetId)} className="flex gap-2">
          <label htmlFor="collectionId" className="sr-only">Collection</label>
          <select id="collectionId" name="collectionId" className="h-10 flex-1 rounded-md border border-line bg-white px-2 text-sm">
            {available.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <Button variant="outline" type="submit">Add to collection</Button>
        </form>
      ) : (
        <p className="text-sm text-navy-500">{state.collections.length ? "Already in all your collections." : <>Create a collection in <Link className="text-accent" href="/buyer/collections">your dashboard</Link> to organise assets.</>}</p>
      )}
    </div>
  );
}
