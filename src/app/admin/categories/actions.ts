"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export async function saveCategory(id: number | null, form: FormData): Promise<void> {
  await requireRole(["admin"]);
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_save_category", {
    p_id: id, p_slug: String(form.get("slug") ?? ""), p_name: String(form.get("name") ?? ""), p_sort: Math.trunc(Number(form.get("sort") ?? 0)) || 0,
  });
  if (error) redirect("/admin/categories?error=" + encodeURIComponent(error.message.match(/^admin: (.+)$/)?.[1] ?? "Could not save."));
  revalidatePath("/admin/categories");
  redirect("/admin/categories?notice=Saved.");
}
