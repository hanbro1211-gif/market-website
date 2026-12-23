import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";
import { listCollections, listFavorites } from "@/lib/marketplace/queries";

export const metadata = { title: "Your dashboard" };

export default async function BuyerDashboard() {
  const { user, roles } = await requireRole(["buyer", "contributor", "moderator", "admin"]);
  const [favs, cols] = await Promise.all([listFavorites(), listCollections()]);
  return (
    <div>
      <h1 className="text-2xl font-semibold">Your dashboard</h1>
      <p className="mt-2 text-sm text-navy-500">{user.email} · roles: {roles.join(", ")}</p>
      <dl className="mt-6 grid max-w-md grid-cols-2 gap-4">
        <div className="rounded-md border border-line p-4"><dt className="text-xs text-navy-500">Favorites</dt><dd className="text-2xl font-semibold">{favs.length}</dd></div>
        <div className="rounded-md border border-line p-4"><dt className="text-xs text-navy-500">Collections</dt><dd className="text-2xl font-semibold">{cols.length}</dd></div>
      </dl>
      <p className="mt-6 text-sm text-navy-500">Purchases, downloads and subscriptions arrive with checkout in a later release.</p>
      <Link href="/contributor" className="mt-6 inline-block rounded-md border border-line px-4 py-2 text-sm font-medium text-accent">{roles.includes("contributor") ? "Open contributor dashboard" : "Sell my work"}</Link>
    </div>
  );
}

