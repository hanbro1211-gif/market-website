"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";

const back = (kind: "notice" | "error", msg: string): never => redirect(`/admin/pricing?${kind}=${encodeURIComponent(msg)}`);

export async function savePrice(form: FormData): Promise<void> {
  await requireRole(["admin"]);
  const parsed = z.object({
    license: z.coerce.number().int().positive(),
    media: z.enum(["image", "video", "vector", "illustration"]),
    amount: z.string().trim().regex(/^\d{1,5}(\.\d{1,2})?$/),
  }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return back("error", "Enter a price such as 29 or 29.50.");
  const minor = Math.round(Number(parsed.data.amount) * 100);
  if (minor < 50) return back("error", "The lowest price is 0.50.");
  const supabase = await createClient(); // RLS also restricts writes to admins
  const { error } = await supabase.from("license_prices").upsert(
    { license_type_id: parsed.data.license, media_type: parsed.data.media, amount_minor: minor, active: form.get("active") === "on" },
    { onConflict: "license_type_id,media_type" },
  );
  if (error) return back("error", "Could not save the price.");
  revalidatePath("/admin/pricing");
  revalidatePath("/pricing");
  back("notice", "Price saved.");
}
