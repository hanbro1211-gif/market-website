import type { AppRole } from "./roles-shared";

export type AccountIntent = "buyer" | "contributor";

export function signupIntent(value: unknown): AccountIntent {
  return value === "contributor" || value === "1" ? "contributor" : "buyer";
}

export function safeNext(value: unknown): string | null {
  return typeof value === "string" && value.startsWith("/") && !value.startsWith("//") && !value.includes("\\") && !/[\u0000-\u001f]/.test(value)
    ? value : null;
}

export function defaultDashboard(roles: AppRole[], intent: AccountIntent = "buyer") {
  return roles.includes("contributor") || intent === "contributor" ? "/contributor" : "/buyer";
}
