import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  const { roles } = await requireRole(["admin", "moderator"]);
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold">Admin overview</h1>
      {roles.includes("admin") && <p className="mt-6 text-sm"><Link className="text-accent" href="/admin/finance">Finance: payouts, refunds →</Link></p>}
      {roles.includes("admin") && <p className="mt-6 text-sm"><Link className="text-accent" href="/admin/pricing">Licence prices →</Link></p>}
      {roles.includes("admin") && <p className="mt-6 text-sm"><Link className="text-accent" href="/admin/users">Users: suspend accounts, manage moderators →</Link></p>}
      {roles.includes("admin") && <p className="mt-6 text-sm"><Link className="text-accent" href="/admin/support">Support inbox →</Link></p>}
      <p className="mt-6 text-sm"><Link className="text-accent" href="/admin/moderation">Asset moderation: review submissions →</Link></p>
      {roles.includes("admin") && <p className="mt-6 text-sm"><Link className="text-accent" href="/admin/compliance">Contributor identity and tax verification →</Link></p>}
    </div>
  );
}

