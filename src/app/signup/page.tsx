import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

export const metadata = { title: "Sign up" };

export default function SignupPage() {
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-2 text-2xl font-semibold">Create your account</h1>
      <p className="mb-6 text-sm text-navy-500">Everyone starts as a buyer. You can apply to become a contributor from your dashboard.</p>
      <AuthForm mode="signup" />
      <p className="mt-6 text-sm text-navy-500">Already registered? <Link className="text-accent" href="/login">Log in</Link></p>
    </div>
  );
}
