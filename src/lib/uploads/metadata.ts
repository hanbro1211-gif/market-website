import { z } from "zod";

export function normalizeKeywords(input: string | string[]): string[] {
  const parts = Array.isArray(input) ? input : input.split(/[,\n;]/);
  const seen = new Set<string>();
  for (const raw of parts) {
    const k = raw.toLowerCase().replace(/<[^>]*>/g, " ").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim();
    if (k.length >= 2 && k.length <= 40) seen.add(k);
    if (seen.size >= 50) break;
  }
  return [...seen];
}

export function orientationFor(width: number, height: number): "horizontal" | "vertical" | "square" {
  const ratio = width / height;
  if (ratio >= 0.95 && ratio <= 1.05) return "square";
  return ratio > 1 ? "horizontal" : "vertical";
}

export const metadataSchema = z.object({
  title: z.string().trim().min(3, "Title needs at least 3 characters").max(200),
  description: z.string().trim().max(2000).default(""),
  keywords: z.string().max(4000).transform(normalizeKeywords),
  category: z.string().trim().min(1, "Choose a category").max(60),
  secondaryCategory: z.string().trim().max(60).optional(),
  aiGenerated: z.boolean(),
  containsPeople: z.boolean(),
  containsProperty: z.boolean(),
});

export function parseMetadataForm(fd: FormData) {
  const checked = (k: string) => fd.get(k) === "on";
  return metadataSchema.safeParse({
    title: fd.get("title") ?? "",
    description: fd.get("description") ?? "",
    keywords: fd.get("keywords") ?? "",
    category: fd.get("category") ?? "",
    secondaryCategory: (fd.get("secondaryCategory") as string) || undefined,
    aiGenerated: checked("aiGenerated"),
    containsPeople: checked("containsPeople"),
    containsProperty: checked("containsProperty"),
  });
}
