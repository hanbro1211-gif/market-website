"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { landingAfterAuthentication } from "@/lib/auth/finish-login";

export async function confirmEmail(form: FormData) {
  const hash = form.get("token_hash");
  // Token hashes come from Supabase, not from an arbitrary redirect parameter.
  if (typeof hash !== "string" || !/^[a-zA-Z0-9_-]{16,256}$/.test(hash)) redirect("/login?verification=retry");
  const supabase = await createClient();
  const {error} = await supabase.auth.verifyOtp({token_hash:hash,type:"email"});
  if (error) redirect("/login?verification=retry");
  redirect(await landingAfterAuthentication(supabase));
}
