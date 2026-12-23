"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
export async function reviewCompliance(userId:string,kind:"identity"|"tax",decision:"verified"|"rejected",fd:FormData){
  await requireRole(["admin"]);
  const db=await createClient();
  const {error}=await db.rpc("review_compliance",{p_user:z.string().uuid().parse(userId),p_kind:kind,p_decision:decision,p_note:String(fd.get("note")??""),p_reference:String(fd.get("reference")??"")});
  if(error)redirect("/admin/compliance?error="+encodeURIComponent(error.message.match(/^compliance: (.+)$/)?.[1]??"Verification could not be updated."));
  revalidatePath("/admin/compliance");
  redirect("/admin/compliance?notice=Verification%20decision%20saved.");
}
