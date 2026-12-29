import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; verification?: string; password?: string }> }) {
  const { next, verification, password } = await searchParams;
  const contributor = next === "/contributor" || next?.startsWith("/contributor/");
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-6 text-2xl font-semibold">Log in</h1>
      {verification === "retry" && <p role="status" className="mb-4 text-sm text-navy-500">If your email is verified, log in to open your dashboard. Otherwise, open your verification email again.</p>}
      {password === "updated" && <p role="status" className="mb-4 text-sm text-navy-500">Password updated. Log in with your new password.</p>}
      <AuthForm mode="login" next={next} />
      <p className="mt-4 text-sm"><Link className="text-accent" href="/forgot-password">Forgot your password?</Link></p>
      <p className="mt-6 text-sm text-navy-500">No account? <Link className="text-accent" href={contributor ? "/signup?contributor=1" : "/signup"}>Sign up</Link></p>
    </div>
  );
}

