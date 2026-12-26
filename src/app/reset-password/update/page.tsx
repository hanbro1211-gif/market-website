import Link from "next/link";
import { PasswordResetForm } from "@/components/password-reset-form";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Set a new password" };

export default async function UpdatePasswordPage() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-2 text-2xl font-semibold">Set a new password</h1>
      {data.user ? (
        <>
          <p className="mb-6 text-sm text-navy-500">Choose a new password for your MediaFlicker account.</p>
          <PasswordResetForm mode="update" />
        </>
      ) : (
        <>
          <p className="mb-6 text-sm text-navy-500">This reset link is invalid or has expired. Request a new one to continue.</p>
          <Link className="text-accent hover:underline" href="/forgot-password">Request another reset link</Link>
        </>
      )}
    </div>
  );
}
