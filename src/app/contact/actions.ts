"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function sendSupportMessage(form: FormData): Promise<void> {
  // Honeypot: real visitors never see or fill this field.
  if (String(form.get("website") ?? "")) redirect("/contact?notice=Message%20sent.");
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_support_message", {
    p_email: String(form.get("email") ?? ""), p_subject: String(form.get("subject") ?? ""), p_message: String(form.get("message") ?? ""),
  });
  if (error) redirect("/contact?error=" + encodeURIComponent(error.message.match(/^support: (.+)$/)?.[1] ?? "Your message could not be sent. Please try again later."));
  redirect("/contact?notice=" + encodeURIComponent("Message received. We will reply to your email address."));
}
