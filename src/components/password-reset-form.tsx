"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { requestPasswordReset, updatePassword, type FormState } from "@/app/actions";

export function PasswordResetForm({ mode }: { mode: "request" | "update" }) {
  const actionFn = mode === "request" ? requestPasswordReset : updatePassword;
  const [state, action, pending] = useActionState<FormState, FormData>(actionFn, undefined);
  const [email, setEmail] = useState("");
  return (
    <form action={action} className="space-y-4">
      {mode === "request" ? (
        <Field id="email" label="Registered email address" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
      ) : (
        <>
          <Field id="password" label="New password (at least 10 characters)" type="password" autoComplete="new-password" minLength={10} maxLength={128} required />
          <Field id="confirmPassword" label="Confirm new password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required />
        </>
      )}
      {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      {state?.message && <p role="status" className="text-sm text-green-700">{state.message}</p>}
      <Button type="submit" className="w-full" disabled={pending}>{pending ? "Please wait…" : mode === "request" ? "Send reset link" : "Save new password"}</Button>
    </form>
  );
}
