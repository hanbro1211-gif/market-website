import Link from "next/link";
import { requireRole } from "@/lib/auth/roles";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { roles } = await requireRole(["admin", "moderator"]);
  const links: [string, string, boolean][] = [
    ["Overview", "/admin", false], ["Moderation", "/admin/moderation", false], ["Published assets", "/admin/assets", true], ["Users", "/admin/users", true],
    ["Categories", "/admin/categories", true], ["Prices", "/admin/pricing", true], ["Orders", "/admin/orders", true], ["Finance", "/admin/finance", true],
    ["Identity & tax", "/admin/compliance", true], ["Support", "/admin/support", true], ["Audit log", "/admin/audit", true], ["System health", "/admin/health", true],
  ];
  return (
    <>
      <nav aria-label="Admin" className="mx-auto flex max-w-7xl flex-wrap gap-x-5 gap-y-2 border-b border-line px-4 py-3 text-sm sm:px-6">
        {links.filter(([, , adminOnly]) => !adminOnly || roles.includes("admin")).map(([label, href]) => <Link key={href} href={href} className="hover:text-accent">{label}</Link>)}
      </nav>
      {children}
    </>
  );
}
