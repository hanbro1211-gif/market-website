"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

const done = (error: { message: string } | null, ok: string): never => {
  if (error) redirect("/admin/users?error=" + encodeURIComponent(error.message.match(/^admin: (.+)$/)?.[1] ?? "The change could not be saved."));
  revalidatePath("/admin/users");
  redirect("/admin/users?notice=" + encodeURIComponent(ok));
};

export async function setAccountStatus(userId: string, form: FormData): Promise<void> {
  await requireRole(["admin"]);
  const id = z.string().uuid().parse(userId);
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_account_status", { p_user: id, p_status: String(form.get("status") ?? ""), p_reason: String(form.get("reason") ?? "") });
  done(error, "Account status saved.");
}

export async function setModerator(userId: string, enabled: boolean, _form: FormData): Promise<void> {
  await requireRole(["admin"]);
  const id = z.string().uuid().parse(userId);
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_moderator", { p_user: id, p_enabled: enabled === true });
  done(error, enabled ? "Moderator access granted." : "Moderator access removed.");
}
