export const ROLES = ["buyer", "contributor", "moderator", "admin"] as const;
export type AppRole = (typeof ROLES)[number];

export function canAccess(roles: AppRole[], allowed: AppRole[]) {
  return roles.some((r) => allowed.includes(r));
}
