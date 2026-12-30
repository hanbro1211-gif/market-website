import { Button } from "@/components/ui/button";
import { Flash } from "@/components/flash";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { setAccountStatus, setModerator } from "./actions";

export const metadata = { title: "Users" };
type Row = { id: string; email: string; display_name: string | null; account_status: string; roles: string[]; created_at: string };

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ q?: string; page?: string; error?: string; notice?: string }> }) {
  const { user } = await requireRole(["admin"]);
  const { q = "", page: raw, error, notice } = await searchParams;
  const page = Math.max(1, Math.min(1000, Number.parseInt(raw ?? "1", 10) || 1));
  const supabase = await createClient();
  const result = await supabase.rpc("admin_list_users", { p_q: q.slice(0, 100), p_offset: (page - 1) * 50 });
  const users = (result.data ?? []) as Row[];
  const link = (n: number) => `/admin/users?page=${n}${q ? `&q=${encodeURIComponent(q)}` : ""}`;
  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">Users</h1>
      <Flash error={result.error ? "Users could not be loaded." : error} notice={notice} />
      <form className="mb-6 flex gap-2 text-sm">
        <input name="q" defaultValue={q} placeholder="Search by email or name" aria-label="Search users" className="h-9 w-full max-w-sm rounded-md border border-line px-3" />
        <Button size="sm" type="submit">Search</Button>
      </form>
      {!result.error && !users.length && <p className="text-sm text-navy-500">No users found.</p>}
      <ul className="space-y-3">
        {users.map((u) => {
          const locked = u.id === user.id || u.roles.includes("admin");
          const moderator = u.roles.includes("moderator");
          return (
            <li key={u.id} className="rounded-md border border-line p-4 text-sm">
              <p className="font-medium">{u.display_name || "(no name)"} <span className="font-normal text-navy-500">· {u.email}</span></p>
              <p className="text-navy-500">Status: {u.account_status} · Roles: {u.roles.join(", ") || "buyer"} · Joined {u.created_at.slice(0, 10)}</p>
              {locked ? <p className="mt-2 text-navy-500">Administrator accounts cannot be changed here.</p> : (
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <form action={setAccountStatus.bind(null, u.id)} className="flex flex-wrap items-center gap-2">
                    <select name="status" defaultValue={u.account_status} aria-label={`Status for ${u.email}`} className="h-9 rounded-md border border-line px-2">
                      <option value="active">active</option><option value="restricted">restricted</option><option value="suspended">suspended</option>
                    </select>
                    <input name="reason" maxLength={500} placeholder="Reason (needed to restrict)" aria-label="Reason" className="h-9 rounded-md border border-line px-2" />
                    <Button size="sm" type="submit">Save</Button>
                  </form>
                  <form action={setModerator.bind(null, u.id, !moderator)}>
                    <Button size="sm" variant="outline" type="submit">{moderator ? "Remove moderator" : "Make moderator"}</Button>
                  </form>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-6 flex gap-4 text-sm">
        {page > 1 && <a className="text-accent" href={link(page - 1)}>← Newer</a>}
        {users.length === 50 && <a className="text-accent" href={link(page + 1)}>Older →</a>}
      </div>
    </div>
  );
}
