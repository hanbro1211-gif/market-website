"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
export async function submitCompliance(fd: FormData) {
  await requireRole(["contributor"]);
  const db=await createClient();
  const {error}=await db.rpc("submit_compliance",{p_country:String(fd.get("country")??"").trim().toUpperCase(),p_entity:String(fd.get("entity")??"")});
  if(error) redirect("/contributor/verification?error="+encodeURIComponent(error.message.match(/^compliance: (.+)$/)?.[1]??"Could not submit verification."));
  revalidatePath("/contributor/verification");
  revalidatePath("/contributor/payouts");
  redirect("/contributor/verification?notice=Verification%20request%20submitted.");
}
