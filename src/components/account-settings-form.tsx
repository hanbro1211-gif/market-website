"use client";

import { useActionState } from "react";
import { saveAccountSettings, type FormState } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

export function AccountSettingsForm({ displayName }: { displayName: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveAccountSettings, undefined);
  return (
    <form action={action} className="max-w-xl space-y-5">
      <section className="space-y-3">
        <h2 className="font-medium">Profile</h2>
        <Field id="displayName" label="Display name" defaultValue={displayName} autoComplete="name" minLength={2} maxLength={80} required />
      </section>
      <section className="space-y-3 border-t border-line pt-5">
        <h2 className="font-medium">Change password</h2>
        <p className="text-sm text-navy-500">Leave both password fields empty if you do not want to change your password.</p>
        <Field id="password" label="New password" type="password" autoComplete="new-password" minLength={10} maxLength={128} />
        <Field id="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" minLength={10} maxLength={128} />
      </section>
      {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      {state?.message && <p role="status" className="text-sm text-green-700">{state.message}</p>}
      <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save settings"}</Button>
    </form>
  );
}
