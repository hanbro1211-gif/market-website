import { createClient } from "@/lib/supabase/server";
import { PAGE_SIZE, type BrowseParams } from "./search-params";
import { FALLBACK_CATEGORIES, type AssetCardData, type AssetDetail, type NamedRef } from "./types";

import { hasPublicSupabaseConfig } from "@/lib/env";
import { unstable_rethrow } from "next/navigation";

export const isConfigured = hasPublicSupabaseConfig;

export type SearchResult = {
  rows: AssetCardData[];
  total: number;
  status: "ready" | "unconfigured" | "unavailable";
};

type SearchInput = Partial<BrowseParams> & { category?: string; contributor?: string; limit?: number };

export async function searchAssets(p: SearchInput): Promise<SearchResult> {
  if (!isConfigured()) return { rows: [], total: 0, status: "unconfigured" };
  try {
    const supabase = await createClient();
    const limit = p.limit ?? PAGE_SIZE;
    const { data, error } = await supabase.rpc("search_assets", {
      p_q: p.q ?? null,
      p_media: p.type ?? null,
      p_category: p.category ?? null,
      p_orientation: p.orientation ?? null,
      p_min_width: p.minWidth ?? null,
      p_max_duration: p.maxDuration ?? null,
      p_contributor: p.contributor ?? null,
      p_sort: p.sort ?? "relevance",
      p_limit: limit,
      p_offset: ((p.page ?? 1) - 1) * limit,
    });
    if (error) {
      console.error("search_assets RPC failed:", { code: error.code, message: error.message });
      return { rows: [], total: 0, status: "unavailable" };
    }
    const rows = (data ?? []) as (AssetCardData & { total_count: number })[];
    return { rows, total: Number(rows[0]?.total_count ?? 0), status: "ready" };
  } catch (error) {
    unstable_rethrow(error);
    console.error("search_assets request failed");
    return { rows: [], total: 0, status: "unavailable" };
  }
}

export async function logSearch(q: string, resultCount: number) {
  if (!isConfigured()) return;
  try {
    const supabase = await createClient();
    await supabase.rpc("log_search", { p_q: q, p_result_count: resultCount });
  } catch {
    /* analytics must never break search */
  }
}

export async function getCategories(): Promise<NamedRef[]> {
  if (!isConfigured()) return FALLBACK_CATEGORIES;
  const supabase = await createClient();
  const { data } = await supabase.from("asset_categories").select("slug, name").order("sort_order");
  return data?.length ? (data as NamedRef[]) : FALLBACK_CATEGORIES;
}

export async function getTrendingSearches(): Promise<string[]> {
  if (!isConfigured()) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("trending_searches", { p_limit: 8 });
  return ((data ?? []) as { term: string }[]).map((r) => r.term);
}

export async function getFeaturedContributors() {
  if (!isConfigured()) return [];
  const supabase = await createClient();
  const { data } = await supabase
    .from("public_contributors").select("id, display_name, asset_count")
    .order("asset_count", { ascending: false }).limit(6);
  return (data ?? []) as { id: string; display_name: string; asset_count: number }[];
}

export async function getContributor(id: string) {
  if (!isConfigured()) return null;
  const supabase = await createClient();
  const { data } = await supabase.from("public_contributors").select("id, display_name, bio, asset_count").eq("id", id).maybeSingle();
  return data as { id: string; display_name: string; bio: string | null; asset_count: number } | null;
}

export async function getAssetDetail(id: string): Promise<AssetDetail | null> {
  if (!isConfigured()) return null;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_asset_detail", { p_id: id });
  if (error || !data) return null;
  return data as AssetDetail;
}

export async function getAssetCards(ids: string[]): Promise<AssetCardData[]> {
  if (!ids.length) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_asset_cards", { p_ids: ids });
  const byId = new Map(((data ?? []) as AssetCardData[]).map((r) => [r.id, r]));
  return ids.map((i) => byId.get(i)).filter((r): r is AssetCardData => Boolean(r)); // keeps caller's order
}

export async function suggestTerms(q: string): Promise<string[]> {
  if (!isConfigured()) return [];
  const supabase = await createClient();
  const { data } = await supabase.rpc("suggest_terms", { p_q: q });
  return ((data ?? []) as { term: string }[]).map((r) => r.term);
}

/* ---------- buyer ---------- */
export async function getBuyerAssetState(assetId: string) {
  if (!isConfigured()) return null;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return null;
  const [fav, cols, items] = await Promise.all([
    supabase.from("favorites").select("asset_id").eq("asset_id", assetId).maybeSingle(),
    supabase.from("collections").select("id, name").order("name"),
    supabase.from("collection_items").select("collection_id").eq("asset_id", assetId),
  ]);
  const inIds = new Set((items.data ?? []).map((i) => i.collection_id as string));
  return {
    favorited: Boolean(fav.data),
    collections: ((cols.data ?? []) as { id: string; name: string }[]).map((c) => ({ ...c, has: inIds.has(c.id) })),
  };
}

export async function listFavorites(): Promise<AssetCardData[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("favorites").select("asset_id").order("created_at", { ascending: false }).limit(200);
  return getAssetCards((data ?? []).map((r) => r.asset_id as string));
}

export async function listCollections() {
  const supabase = await createClient();
  const { data } = await supabase.from("collections").select("id, name, created_at, collection_items(count)").order("created_at", { ascending: false });
  return ((data ?? []) as unknown as { id: string; name: string; collection_items: { count: number }[] }[]).map((c) => ({
    id: c.id, name: c.name, count: c.collection_items[0]?.count ?? 0,
  }));
}

export async function getCollection(id: string) {
  const supabase = await createClient();
  const { data: col } = await supabase.from("collections").select("id, name").eq("id", id).maybeSingle();
  if (!col) return null;
  const { data: items } = await supabase.from("collection_items").select("asset_id").eq("collection_id", id).order("added_at", { ascending: false }).limit(200);
  return { ...(col as { id: string; name: string }), assets: await getAssetCards((items ?? []).map((i) => i.asset_id as string)) };
}

export async function getCurrency(): Promise<string> {
  if (!isConfigured()) return "USD";
  const supabase = await createClient();
  const { data } = await supabase.from("platform_settings").select("value").eq("key", "commerce.currency").maybeSingle();
  return typeof data?.value === "string" ? data.value : "USD";
}
