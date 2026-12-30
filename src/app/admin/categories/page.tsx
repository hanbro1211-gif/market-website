import { Button } from "@/components/ui/button";
import { Flash } from "@/components/flash";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { saveCategory } from "./actions";

export const metadata = { title: "Categories" };

export default async function CategoriesPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
  await requireRole(["admin"]);
  const { error, notice } = await searchParams;
  const supabase = await createClient();
  const list = await supabase.from("asset_categories").select("id, slug, name, sort_order").order("sort_order");
  const inp = "h-9 rounded-md border border-line px-2";
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="mb-2 text-2xl font-semibold">Categories</h1>
      <p className="mb-6 text-sm text-navy-500">Rename, reorder or add categories. A category&apos;s web address stays fixed so existing links keep working.</p>
      <Flash error={list.error ? "Categories could not be loaded." : error} notice={notice} />
      {(list.data ?? []).map((c) => (
        <form key={`${c.id}-${c.name}-${c.sort_order}`} action={saveCategory.bind(null, c.id)} className="mb-2 flex flex-wrap items-center gap-2 text-sm">
          <input name="name" defaultValue={c.name} required aria-label="Name" className={`${inp} w-64`} />
          <input name="sort" type="number" min={0} max={1000} defaultValue={c.sort_order} aria-label="Order" className={`${inp} w-20`} />
          <span className="w-40 text-navy-500">/{c.slug}</span>
          <Button size="sm" type="submit">Save</Button>
        </form>
      ))}
      <h2 className="mb-2 mt-8 font-medium">Add a category</h2>
      <form action={saveCategory.bind(null, null)} className="flex flex-wrap items-center gap-2 text-sm">
        <input name="name" required placeholder="Name" aria-label="Name" className={inp} />
        <input name="slug" required placeholder="web-address" aria-label="Web address" className={inp} />
        <input name="sort" type="number" min={0} max={1000} defaultValue={100} aria-label="Order" className={`${inp} w-20`} />
        <Button size="sm" type="submit">Add</Button>
      </form>
    </div>
  );
}
