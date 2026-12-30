import { Button } from "@/components/ui/button";
import { Flash } from "@/components/flash";
import { sendSupportMessage } from "./actions";

export const metadata = { title: "Contact support" };

export default async function ContactPage({ searchParams }: { searchParams: Promise<{ error?: string; notice?: string }> }) {
  const { error, notice } = await searchParams;
  const field = "w-full rounded-md border border-line px-3 py-2";
  return (
    <div className="mx-auto max-w-xl px-4 py-10 sm:px-6">
      <h1 className="mb-2 text-2xl font-semibold">Contact support</h1>
      <p className="mb-6 text-sm text-navy-500">Questions about your account, a licence, an upload or a copyright concern.</p>
      <Flash error={error} notice={notice} />
      <form action={sendSupportMessage} className="space-y-4 text-sm">
        <label className="block">Your email<input name="email" type="email" required maxLength={254} autoComplete="email" className={`mt-1 ${field}`} /></label>
        <label className="block">Subject<input name="subject" required minLength={3} maxLength={150} className={`mt-1 ${field}`} /></label>
        <label className="block">Message<textarea name="message" required minLength={10} maxLength={4000} rows={7} className={`mt-1 ${field}`} /></label>
        <input name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
        <Button type="submit">Send message</Button>
      </form>
    </div>
  );
}
