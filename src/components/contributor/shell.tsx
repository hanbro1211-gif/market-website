import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";

export async function ContributorShell({ children }: { children: React.ReactNode }) {
  await requireRole(["contributor"]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <nav aria-label="Contributor" className="mb-8 flex gap-6 border-b border-line pb-3 text-sm">
        <Link href="/contributor" className="hover:text-accent">Dashboard</Link>
        <Link href="/contributor/upload" className="hover:text-accent">Upload</Link>
        <Link href="/contributor/assets" className="hover:text-accent">My assets</Link>
        <Link href="/contributor/earnings" className="hover:text-accent">Earnings</Link>
        <Link href="/contributor/payouts" className="hover:text-accent">Payouts</Link>
        <Link href="/contributor/settings" className="hover:text-accent">Profile</Link>
      </nav>
      {children}
    </div>
  );
}
