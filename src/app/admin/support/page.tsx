import { Button } from "@/components/ui/button";
import { Flash } from "@/components/flash";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { setMessageStatus } from "./actions";

export const metadata = { title: "Support inbox" };

export default async function SupportInbox() {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { data, error } = await supabase.from("support_messages").select("id, email, subject, message, status, created_at")
    .order("status", { ascending: false }).order("created_at", { ascending: false }).limit(100);
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <h1 className="mb-6 text-2xl font-semibold">Support inbox</h1>
      <Flash error={error ? "Messages could not be loaded." : undefined} />
      {!error && !data?.length && <p className="text-sm text-navy-500">No messages yet.</p>}
      <ul className="space-y-4">
        {(data ?? []).map((m) => (
          <li key={m.id} className="rounded-md border border-line p-4 text-sm">
            <p className="font-medium">{m.subject} <span className="font-normal text-navy-500">({m.status})</span></p>
            <p className="text-navy-500"><a className="text-accent" href={`mailto:${m.email}`}>{m.email}</a> · {new Date(m.created_at).toLocaleString("en-GB", { timeZone: "Asia/Karachi" })}</p>
            <p className="my-3 whitespace-pre-wrap">{m.message}</p>
            <form action={setMessageStatus.bind(null, m.id, m.status === "open" ? "closed" : "open")}>
              <Button size="sm" variant="outline" type="submit">{m.status === "open" ? "Mark closed" : "Reopen"}</Button>
            </form>
          </li>
        ))}
      </ul>
    </div>
  );
}
