"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { submitForReview } from "@/app/contributor/actions";

export function SubmitForm({ assetId }: { assetId: string }) {
  const [state, action, pending] = useActionState(submitForReview.bind(null, assetId), undefined);
  return (
    <form action={action} className="space-y-3 text-sm">
      <label className="flex items-start gap-2"><input type="checkbox" name="owner" required className="mt-1" />
        <span>I confirm that I created this work or hold all rights needed to license it to others, that it was not downloaded or licensed from a stock site (such as Shutterstock, Adobe Stock or Getty), and that the details I provided are accurate.</span></label>
      <label className="flex items-start gap-2"><input type="checkbox" name="thirdParty" className="mt-1" />
        <span>This work includes third-party content (logos, artwork, licensed elements).</span></label>
      {state?.error && <p role="alert" className="text-red-600">{state.error}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Submitting…" : "Submit for review"}</Button>
      <p className="text-xs text-navy-500">Save your details before submitting. Automated and human review arrive in the next release; submitted assets wait in the review queue and are never published automatically.</p>
    </form>
  );
}
