import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth-form";
import { signupIntent } from "@/lib/auth/account-routing";
import { hasPublicSupabaseConfig } from "@/lib/env";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Sign up" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ contributor?: string }> }) {
  const intent = signupIntent((await searchParams).contributor);
  const seller = intent === "contributor";
  if (seller && hasPublicSupabaseConfig()) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    if (data.user) redirect("/contributor");
  }
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-2 text-2xl font-semibold">{seller ? "Create your contributor account" : "Create your account"}</h1>
      <p className="mb-6 text-sm text-navy-500">{seller ? "Upload your work, manage your assets, and track review status from your contributor dashboard." : "Choose whether you want to browse and buy assets or sell your own work."}</p>
      <AuthForm mode="signup" intent={intent} />
      <p className="mt-6 text-sm text-navy-500">Already registered? <Link className="text-accent" href={seller ? "/login?next=/contributor" : "/login"}>Log in</Link></p>
    </div>
  );
}
