import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";

export default async function BuyerLayout({ children }: { children: React.ReactNode }) {
  await requireRole(["buyer", "contributor", "moderator", "admin"]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <nav aria-label="Dashboard" className="mb-8 flex gap-6 border-b border-line pb-3 text-sm">
        <Link href="/buyer" className="hover:text-accent">Overview</Link>
        <Link href="/buyer/favorites" className="hover:text-accent">Favorites</Link>
        <Link href="/buyer/collections" className="hover:text-accent">Collections</Link>
        <Link href="/buyer/purchases" className="hover:text-accent">Purchases</Link>
        <Link href="/buyer/downloads" className="hover:text-accent">Downloads</Link>
        <Link href="/buyer/subscription" className="hover:text-accent">Subscription</Link>
      </nav>
      {children}
    </div>
  );
}
