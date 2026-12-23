import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; verification?: string }> }) {
  const { next, verification } = await searchParams;
  const contributor = next === "/contributor" || next?.startsWith("/contributor/");
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-6 text-2xl font-semibold">Log in</h1>
      {verification === "retry" && <p role="status" className="mb-4 text-sm text-navy-500">If your email is verified, log in to open your dashboard. Otherwise, open your verification email again.</p>}
      <AuthForm mode="login" next={next} />
      <p className="mt-6 text-sm text-navy-500">No account? <Link className="text-accent" href={contributor ? "/signup?contributor=1" : "/signup"}>Sign up</Link></p>
    </div>
  );
}

