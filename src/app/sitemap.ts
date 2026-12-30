import type { MetadataRoute } from "next";
import { getCategories, searchAssets } from "@/lib/marketplace/queries";

export const dynamic = "force-dynamic";
const site = () => (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/$/, "");

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [categories, assets] = await Promise.all([getCategories(), searchAssets({ sort: "newest", limit: 100 })]);
  return [
    "", "/search", "/pricing", "/about", "/faq", "/contact", "/terms", "/privacy", "/copyright",
    ...categories.map((c) => `/category/${c.slug}`),
    ...assets.rows.map((a) => `/asset/${a.id}`),
  ].map((path) => ({ url: `${site()}${path}` }));
}
