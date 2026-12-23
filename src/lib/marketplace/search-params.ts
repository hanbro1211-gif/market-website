import { z } from "zod";
import { MEDIA_TYPES } from "./types";

export const PAGE_SIZE = 24;

const schema = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(MEDIA_TYPES).optional(),
  orientation: z.enum(["horizontal", "vertical", "square"]).optional(),
  minWidth: z.coerce.number().int().min(0).max(100000).optional(),
  maxDuration: z.coerce.number().min(0).max(36000).optional(),
  sort: z.enum(["relevance", "newest"]).default("relevance"),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

export type BrowseParams = z.infer<typeof schema>;

/** Never throws: invalid or empty values fall back to defaults. */
export function parseSearchParams(raw: Record<string, string | string[] | undefined>): BrowseParams {
  const cleaned: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    const value = Array.isArray(v) ? v[0] : v;
    if (value !== undefined && value !== "") cleaned[k] = value;
  }
  const r = schema.safeParse(cleaned);
  if (r.success) return r.data;
  // Drop only the offending keys and retry.
  for (const issue of r.error.issues) delete cleaned[String(issue.path[0])];
  return schema.parse(cleaned);
}

export function buildQuery(params: Partial<BrowseParams>, overrides: Partial<BrowseParams> = {}) {
  const merged = { ...params, ...overrides };
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(merged)) {
    if (v === undefined || v === "" || (k === "page" && v === 1) || (k === "sort" && v === "relevance")) continue;
    qs.set(k, String(v));
  }
  const s = qs.toString();
  return s ? `?${s}` : "";
}
