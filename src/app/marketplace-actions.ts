"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const uuid = z.string().uuid();

async function authed() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  return { supabase, user };
}

export async function toggleFavorite(assetId: string, _fd: FormData): Promise<void> {
  const id = uuid.parse(assetId);
  const { supabase, user } = await authed();
  const { data: removed } = await supabase.from("favorites").delete().eq("asset_id", id).eq("user_id", user.id).select("asset_id");
  if (!removed?.length) await supabase.from("favorites").insert({ asset_id: id, user_id: user.id }); // RLS rejects non-visible assets
  revalidatePath(`/asset/${id}`);
  revalidatePath("/buyer/favorites");
}

export async function createCollection(formData: FormData): Promise<void> {
  const name = z.string().trim().min(1).max(80).safeParse(formData.get("name"));
  if (!name.success) redirect("/buyer/collections?error=Enter%20a%20name%20(1-80%20characters)");
  const { supabase, user } = await authed();
  const { error } = await supabase.from("collections").insert({ name: name.data, user_id: user.id });
  if (error) redirect("/buyer/collections?error=Could%20not%20create%20that%20collection%20(name%20already%20used%20or%20limit%20reached)");
  revalidatePath("/buyer/collections");
  redirect("/buyer/collections");
}

export async function addToCollection(assetId: string, formData: FormData): Promise<void> {
  const asset = uuid.parse(assetId);
  const collection = uuid.safeParse(formData.get("collectionId"));
  if (!collection.success) return;
  const { supabase } = await authed();
  await supabase.from("collection_items").upsert({ collection_id: collection.data, asset_id: asset }, { onConflict: "collection_id,asset_id", ignoreDuplicates: true });
  revalidatePath(`/asset/${asset}`);
  revalidatePath(`/buyer/collections/${collection.data}`);
}

export async function removeFromCollection(collectionId: string, assetId: string, _fd: FormData): Promise<void> {
  const c = uuid.parse(collectionId), a = uuid.parse(assetId);
  const { supabase } = await authed();
  await supabase.from("collection_items").delete().eq("collection_id", c).eq("asset_id", a);
  revalidatePath(`/buyer/collections/${c}`);
}

export async function deleteCollection(collectionId: string, _fd: FormData): Promise<void> {
  const c = uuid.parse(collectionId);
  const { supabase } = await authed();
  await supabase.from("collections").delete().eq("id", c);
  revalidatePath("/buyer/collections");
  redirect("/buyer/collections");
}
