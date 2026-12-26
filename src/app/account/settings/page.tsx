import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountSettingsForm } from "@/components/account-settings-form";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Account settings" };

export default async function AccountSettingsPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login?next=/account/settings");
  const displayName = typeof user.user_metadata?.display_name === "string" ? user.user_metadata.display_name : "";
  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="mb-3 text-sm"><Link className="text-accent hover:underline" href="/">← MediaFlicker</Link></p>
      <h1 className="mb-2 text-2xl font-semibold">Account settings</h1>
      <p className="mb-8 text-sm text-navy-500">Manage your profile and password.</p>
      <div className="mb-8 rounded-md border border-line p-4">
        <p className="text-xs text-navy-500">Registered email address</p>
        <p className="mt-1 break-all text-sm font-medium">{user.email}</p>
        <p className="mt-2 text-xs text-navy-500">Email address changes are not available here.</p>
      </div>
      <AccountSettingsForm displayName={displayName} />
    </div>
  );
}
