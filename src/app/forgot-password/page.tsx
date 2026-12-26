import Link from "next/link";
import { PasswordResetForm } from "@/components/password-reset-form";

export const metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-2 text-2xl font-semibold">Forgot your password?</h1>
      <p className="mb-6 text-sm text-navy-500">Enter the email address registered to your MediaFlicker account. We’ll send a secure password reset link if an account exists.</p>
      <PasswordResetForm mode="request" />
      <p className="mt-6 text-sm text-navy-500"><Link className="text-accent hover:underline" href="/login">Back to log in</Link></p>
    </div>
  );
}
