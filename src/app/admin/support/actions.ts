"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

export async function setMessageStatus(id: number, status: "open" | "closed", _form: FormData): Promise<void> {
  await requireRole(["admin"]);
  const supabase = await createClient();
  await supabase.from("support_messages").update({ status: status === "closed" ? "closed" : "open" }).eq("id", z.number().int().positive().parse(id));
  revalidatePath("/admin/support");
}
