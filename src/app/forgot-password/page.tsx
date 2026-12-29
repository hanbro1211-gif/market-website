import Link from "next/link";
import { requestPasswordReset } from "./actions";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Reset your password", robots: { index: false, follow: false } };

const messages: Record<string, string> = {
  sent: "If an account exists for that address, a reset link is on its way. Open it in this browser.",
  invalid: "Enter a valid email address.",
  unavailable: "Password recovery is temporarily unavailable. Please try again later.",
  expired: "That reset link is invalid or has expired. Request a new one.",
};

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-6 text-2xl font-semibold">Reset your password</h1>
      {status && messages[status] && <p role="status" className="mb-4 text-sm text-navy-500">{messages[status]}</p>}
      <form action={requestPasswordReset} className="space-y-4">
        <label className="block text-sm">Email
          <input name="email" type="email" required autoComplete="email" className="mt-1 w-full rounded-md border px-3 py-2" />
        </label>
        <Button type="submit">Send reset link</Button>
      </form>
      <p className="mt-6 text-sm"><Link className="text-accent" href="/login">Back to log in</Link></p>
    </div>
  );
}
