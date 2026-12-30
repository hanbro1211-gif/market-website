"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { notifyReviewDecision } from "@/lib/email";

export async function retryAsset(id: string, _fd: FormData) {
  await requireRole(["admin", "moderator"]);
  const asset = z.string().uuid().parse(id);
  const db = await createClient();
  const { error } = await db.rpc("admin_retry_processing", { p_asset: asset });
  const path = `/admin/moderation/${asset}`;
  if (error) redirect(path + "?error=" + encodeURIComponent(error.message.match(/^admin: (.+)$/)?.[1] ?? "Could not retry."));
  revalidatePath(path);
  redirect(path + "?notice=" + encodeURIComponent("Queued for processing."));
}

export async function decideAsset(id: string, decision: "approved" | "rejected", fd: FormData) {
  await requireRole(["admin", "moderator"]);
  const asset = z.string().uuid().parse(id);
  const path = `/admin/moderation/${asset}`;
  const feedback = String(fd.get("feedback") ?? "").trim();
  if (feedback.length > 1500) redirect(path + "?error=Feedback%20is%20too%20long.");
  const db = await createClient();
  const { error } = await db.rpc("review_asset", { p_asset: asset, p_decision: decision, p_reason: String(fd.get("reason") ?? ""), p_feedback: feedback });
  if (error) redirect(path + "?error=" + encodeURIComponent(error.message.match(/^review: (.+)$/)?.[1] ?? "Review could not be saved."));
  await notifyReviewDecision(asset);
  revalidatePath("/admin/moderation");
  revalidatePath("/contributor/assets");
  revalidatePath("/contributor/assets/" + asset);
  redirect(path + "?notice=" + encodeURIComponent(decision === "approved" ? "Asset approved and published." : "Asset returned to its contributor."));
}
