"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export async function setPublication(id: string, action: "suspend" | "restore", form: FormData): Promise<void> {
  await requireRole(["admin"]);
  const asset = z.string().uuid().parse(id);
  const supabase = await createClient();
  const { error } = await supabase.rpc("admin_set_publication", { p_asset: asset, p_action: action === "restore" ? "restore" : "suspend", p_reason: String(form.get("reason") ?? "") });
  if (error) redirect("/admin/assets?error=" + encodeURIComponent(error.message.match(/^admin: (.+)$/)?.[1] ?? "Could not save."));
  revalidatePath("/admin/assets");
  revalidatePath(`/asset/${asset}`);
  redirect("/admin/assets?notice=" + encodeURIComponent(action === "suspend" ? "Asset taken down." : "Asset restored."));
}
