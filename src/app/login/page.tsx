import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

export const metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-6 text-2xl font-semibold">Log in</h1>
      <AuthForm mode="login" next={next} />
      <p className="mt-6 text-sm text-navy-500">No account? <Link className="text-accent" href="/signup">Sign up</Link></p>
    </div>
  );
}
