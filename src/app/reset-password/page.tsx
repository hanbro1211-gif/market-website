import { updatePassword } from "./actions";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";
export const metadata = { title: "Choose a new password", robots: { index: false, follow: false } };

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <div className="mx-auto max-w-sm px-4 py-16">
      <h1 className="mb-6 text-2xl font-semibold">Choose a new password</h1>
      {error && <p role="alert" className="mb-4 text-sm text-red-700">{error.slice(0, 200)}</p>}
      <form action={updatePassword} className="space-y-4">
        {(["password", "confirm"] as const).map((n) => (
          <label key={n} className="block text-sm">{n === "password" ? "New password" : "Confirm new password"}
            <input name={n} type="password" required autoComplete="new-password" className="mt-1 w-full rounded-md border px-3 py-2" />
          </label>
        ))}
        <Button type="submit">Save password</Button>
      </form>
    </div>
  );
}
