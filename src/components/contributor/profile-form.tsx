"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { saveContributorProfile } from "@/app/contributor/actions";

export function ProfileForm({ bio, country, portfolio, termsAccepted }: { bio: string; country: string; portfolio: string; termsAccepted: boolean }) {
  const [state, action, pending] = useActionState(saveContributorProfile, undefined);
  return (
    <form action={action} className="max-w-xl space-y-4">
      <div><label htmlFor="bio" className="mb-1 block text-sm font-medium">Public bio</label>
        <textarea id="bio" name="bio" defaultValue={bio} maxLength={1000} rows={4} className="w-full rounded-md border border-line px-3 py-2 text-sm" /></div>
      <Field id="country" label="Country code (2 letters)" defaultValue={country} maxLength={2} />
      <Field id="portfolio" label="Portfolio link (https://…)" defaultValue={portfolio} type="url" />
      {termsAccepted ? <p className="text-sm text-green-700">Contributor terms accepted.</p> : (
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="terms" className="mt-1" />
          <span>I agree to the contributor terms (<a className="text-accent" href="/terms" target="_blank">draft, pending legal review</a>).</span></label>
      )}
      {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      {state?.message && <p role="status" className="text-sm text-green-700">{state.message}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save profile"}</Button>
    </form>
  );
}
