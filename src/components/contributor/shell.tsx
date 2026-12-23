import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";

export async function ContributorShell({ children }: { children: React.ReactNode }) {
  await requireRole(["contributor"]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <nav aria-label="Contributor" className="mb-8 flex flex-wrap gap-x-6 gap-y-3 border-b border-line pb-3 text-sm">
        <Link href="/contributor" className="hover:text-accent">Dashboard</Link>
        <Link href="/contributor/upload" className="hover:text-accent">Upload</Link>
        <Link href="/contributor/assets" className="hover:text-accent">My assets</Link>
        <Link href="/contributor/earnings" className="hover:text-accent">Earnings</Link>
        <Link href="/contributor/payouts" className="hover:text-accent">Payouts</Link>
        <Link href="/contributor/verification" className="hover:text-accent">Identity & tax</Link>
        <Link href="/contributor/settings" className="hover:text-accent">Profile</Link>
        <Link href="/buyer" className="ml-auto text-navy-500 hover:text-accent">Buyer dashboard</Link>
      </nav>
      {children}
    </div>
  );
}

