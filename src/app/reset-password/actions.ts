"use server";
import { redirect } from "next/navigation";
import { signupSchema } from "@/lib/auth/schemas";
import { createClient } from "@/lib/supabase/server";

export async function updatePassword(form: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/forgot-password?status=expired");
  const password = signupSchema.shape.password.safeParse(form.get("password"));
  if (!password.success) redirect("/reset-password?error=" + encodeURIComponent(password.error.issues[0]?.message ?? "Choose a stronger password."));
  if (password.data !== form.get("confirm")) redirect("/reset-password?error=" + encodeURIComponent("The passwords do not match."));
  const { error } = await supabase.auth.updateUser({ password: password.data });
  if (error) redirect("/reset-password?error=" + encodeURIComponent("Could not update the password. Request a new link and try again."));
  await supabase.auth.signOut();
  redirect("/login?password=updated");
}
