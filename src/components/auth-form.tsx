"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { AccountIntent } from "@/lib/auth/account-routing";
import { login, signup, type FormState } from "@/app/actions";

export function AuthForm({ mode, next, intent = "buyer" }: { mode: "login" | "signup"; next?: string; intent?: AccountIntent }) {
  const [state, action, pending] = useActionState<FormState, FormData>(mode === "login" ? login : signup, undefined);
  const [email, setEmail] = useState("");
  return (
    <form action={action} className="space-y-4">
      {mode === "signup" && <>
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="mb-2 text-sm font-medium">I want to</legend>
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-line p-3 text-sm"><input type="radio" name="accountType" value="buyer" defaultChecked={intent === "buyer"} /> Buy assets</label>
          <label className="flex cursor-pointer items-center gap-2 rounded-md border border-line p-3 text-sm"><input type="radio" name="accountType" value="contributor" defaultChecked={intent === "contributor"} /> Sell my work</label>
        </fieldset>
        <Field id="displayName" label="Display name" autoComplete="name" required />
      </>}
      <Field id="email" label="Email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
      <Field id="password" label="Password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required />
      {mode === "login" && <div className="-mt-2 text-right text-sm"><Link className="text-accent hover:underline" href="/forgot-password">Forgot password?</Link></div>}
      {next && <input type="hidden" name="next" value={next} />}
      {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
      {state?.message && <p role="status" className="text-sm text-green-700">{state.message}</p>}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Please wait…" : mode === "login" ? "Log in" : "Create account"}
      </Button>
    </form>
  );
}
