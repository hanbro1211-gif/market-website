import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  await requireRole(["admin", "moderator"]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold">Admin overview</h1>
      <p className="mt-6 text-sm"><Link className="text-accent" href="/admin/finance">Finance: payouts, refunds, verification →</Link></p>
      <p className="mt-6 text-sm text-navy-500">Other admin modules arrive in Phase 5. No metrics are shown until real data exists.</p>
    </div>
  );
}
