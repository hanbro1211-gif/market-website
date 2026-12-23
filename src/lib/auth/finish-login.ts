import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { defaultDashboard, signupIntent, safeNext, type AccountIntent } from "./account-routing";
import type { AppRole } from "./roles-shared";

/** Account intent is not a privileged role. Only the existing authenticated self-service RPC can enroll a contributor. */
export async function landingAfterAuthentication(
  supabase: Awaited<ReturnType<typeof createClient>>,
  options: { next?: unknown; intent?: AccountIntent } = {},
): Promise<string> {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return "/login";
  const requested = safeNext(options.next);
  const intent = options.intent === "contributor" || signupIntent(user.user_metadata?.account_intent) === "contributor"
    ? "contributor" : "buyer";
  const { data } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
  const roles = (data ?? []).map(r => r.role as AppRole);
  if (intent === "contributor" && !roles.includes("contributor")) {
    // Idempotent RPC creates the user's own role/profile; never grants moderator/admin.
    const { error } = await supabase.rpc("become_contributor");
    if (!error) roles.push("contributor");
    else return "/contributor"; // explicit onboarding remains available if the RPC needs retry
  }
  return requested ?? defaultDashboard(roles, intent);
}
