export const MEDIA_TYPES = ["image", "video", "vector", "illustration"] as const;
export type MediaType = (typeof MEDIA_TYPES)[number];

export interface AssetCardData {
  id: string;
  title: string;
  media_type: MediaType;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  orientation: string | null;
  thumb_key: string | null;
  contributor_id: string;
  contributor_name: string | null;
  published_at: string | null;
}

export interface NamedRef { slug: string; name: string }
export interface PreviewRef { key: string; width: number | null; height: number | null }

export interface AssetDetail {
  id: string;
  media_type: MediaType;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
  frame_rate: number | null;
  published_at: string | null;
  status: string;
  title: string;
  description: string | null;
  keywords: string[];
  orientation: string | null;
  ai_generated: boolean;
  category: NamedRef | null;
  secondary_category: NamedRef | null;
  contributor: { id: string; name: string } | null;
  previews: Partial<Record<"thumbnail" | "preview_image" | "preview_video", PreviewRef>>;
}

export const FALLBACK_CATEGORIES: NamedRef[] = [
  ["business-finance", "Business & finance"], ["technology-ai", "Technology & artificial intelligence"],
  ["healthcare-medicine", "Healthcare & medicine"], ["science-research", "Science & research"],
  ["nature-wildlife", "Nature & wildlife"], ["travel-tourism", "Travel & tourism"],
  ["architecture-interiors", "Architecture & interiors"], ["automotive-transportation", "Automotive & transportation"],
  ["education", "Education"], ["food-lifestyle", "Food & lifestyle"], ["abstract-backgrounds", "Abstract backgrounds"],
  ["industrial-manufacturing", "Industrial & manufacturing"], ["people-culture", "People & culture"],
].map(([slug, name]) => ({ slug: slug!, name: name! }));
