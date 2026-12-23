import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { canAccess, type AppRole } from "./roles-shared";

/** Server-side guard. RLS is the real boundary; this gives friendly redirects. */
export async function requireRole(allowed: AppRole[]) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: rows } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
  const roles = (rows ?? []).map((r) => r.role as AppRole);
  if (!canAccess(roles, allowed)) redirect("/");
  return { user, roles };
}
