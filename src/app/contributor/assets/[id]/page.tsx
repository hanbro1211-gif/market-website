import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ContributorShell } from "@/components/contributor/shell";
import { MetadataForm } from "@/components/contributor/metadata-form";
import { ProcessingRefresh } from "@/components/contributor/processing-refresh";
import { StatusBadge } from "@/components/contributor/status-badge";
import { SubmitForm } from "@/components/contributor/submit-form";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { addRelease, deleteDraft, removeRelease, retryProcessing } from "@/app/contributor/actions";
import { requireRole } from "@/lib/auth/roles";
import { aiConfigured } from "@/lib/ai/suggest-metadata";
import { createClient } from "@/lib/supabase/server";
import { uploadProcessingConfigured } from "@/lib/processing/config";
import { formatBytes } from "@/lib/uploads/config";

export const metadata = { title: "Asset" };
type Release = { id: string; holder_name: string; signed_on: string };

function Releases({ assetId, kind, items, editable }: { assetId: string; kind: "model" | "property"; items: Release[]; editable: boolean }) {
  const label = kind === "model" ? "Model releases" : "Property releases";
  return (
    <section className="rounded-md border border-line p-4">
      <h3 className="text-sm font-medium">{label}</h3>
      <p className="mt-1 text-xs text-navy-500">Record each signed release. Keep the signed document yourself; document upload arrives later.</p>
      <ul className="mt-3 space-y-1 text-sm">
        {items.map((r) => (
          <li key={r.id} className="flex items-center justify-between"><span>{r.holder_name} · signed {r.signed_on}</span>
            {editable && <form action={removeRelease.bind(null, assetId, kind, r.id)}><button className="text-xs text-red-600">Remove</button></form>}</li>
        ))}
        {items.length === 0 && <li className="text-navy-500">None recorded.</li>}
      </ul>
      {editable && (
        <form action={addRelease.bind(null, assetId, kind)} className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
          <Field id={`${kind}-holder`} label="Name" name="holder" minLength={2} maxLength={120} required />
          <Field id={`${kind}-signed`} label="Signed on" type="date" required />
          <div className="flex items-end"><Button size="sm" type="submit">Add</Button></div>
        </form>
      )}
    </section>
  );
}

export default async function AssetEditorPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{cleanup?:string}> }) {
  const { id } = await params;
  const {cleanup}=await searchParams;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const { user } = await requireRole(["contributor"]);
  const supabase = await createClient();

  const { data: asset } = await supabase.from("assets")
    .select("id, media_type, original_filename, file_size_bytes, width, height, status, processing_status, processing_error, submitted_at")
    .eq("id", id).eq("contributor_id", user.id).maybeSingle();
  if (!asset) notFound();

  const [{ data: meta }, { data: cats }, { data: prevs }, { data: upload }, models, props, history] = await Promise.all([
    supabase.from("asset_metadata").select("*").eq("asset_id", id).maybeSingle(),
    supabase.from("asset_categories").select("id, slug, name").order("sort_order"),
    supabase.from("asset_previews").select("kind, storage_key").eq("asset_id", id),
    supabase.from("asset_uploads").select("scan_status,intake_provider,status").eq("asset_id", id).maybeSingle(),
    supabase.from("model_releases").select("id, holder_name, signed_on").eq("asset_id", id).order("created_at"),
    supabase.from("property_releases").select("id, holder_name, signed_on").eq("asset_id", id).order("created_at"),
    supabase.from("asset_review_events").select("id,decision,reason,feedback,created_at").eq("asset_id",id).order("id",{ascending:false}),
  ]);
  if (!meta) notFound();

  const categories = (cats ?? []) as { id: number; slug: string; name: string }[];
  const slugOf = (cid: number | null) => categories.find((c) => c.id === cid)?.slug ?? "";
  // Use the same authenticated preview endpoint as buyers and admins. The route
  // checks ownership and signs only branded derivatives from the private bucket.
  const preview = prevs?.some((p) => p.kind === "preview_image") ? `/api/preview/${id}/preview_image` : null;
  const video = prevs?.some((p) => p.kind === "preview_video") ? `/api/preview/${id}/preview_video` : null;
  const editable = ["uploading", "rejected"].includes(asset.status);
  const ready = asset.processing_status === "succeeded";

  return (
    <ContributorShell>
      <p className="mb-2 text-sm"><Link className="text-accent" href="/contributor/assets">← My assets</Link></p>
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold">{meta.title}</h1>
        <StatusBadge value={asset.status} />
      </div>

      <div className="grid gap-10 lg:grid-cols-[1fr_1fr]">
        <div className="space-y-4">
          <div className="overflow-hidden rounded-md bg-gray-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {video ? <video src={video} poster={preview ?? undefined} controls preload="metadata" className="w-full" /> : preview ? <img src={preview} alt={meta.title} className="w-full object-contain" /> : <div className="grid aspect-[4/3] place-items-center px-6 text-center text-sm text-navy-500">
              {asset.processing_status === "failed" ? "Preview could not be generated." : asset.processing_status === "blocked" ? "Stored privately. Waiting for the processing worker to pick up this file." : "Preview is being generated…"}</div>}
          </div>
          <dl className="divide-y divide-line text-sm">
            {([["File", asset.original_filename], ["Size", formatBytes(Number(asset.file_size_bytes))], ["Type", asset.media_type],
              ["Dimensions", asset.width && asset.height ? `${asset.width} × ${asset.height} px` : "—"], ["Orientation", meta.orientation ?? "—"]] as const).map(([k, v]) => (
              <div key={k} className="flex justify-between py-2"><dt className="text-navy-500">{k}</dt><dd className="max-w-[60%] truncate">{v}</dd></div>
            ))}
            <div className="flex justify-between py-2"><dt className="text-navy-500">Processing</dt><dd><StatusBadge value={asset.processing_status} /></dd></div>
            <div className="flex justify-between py-2"><dt className="text-navy-500">Security scan</dt><dd className="capitalize">{(upload?.scan_status ?? "pending").replace("_", " ")}</dd></div>
          </dl>
          <ProcessingRefresh active={upload?.status === "uploaded" && ["blocked","pending","running"].includes(asset.processing_status)} />
          {cleanup === "failed" && <p role="alert" className="text-sm text-red-700">Could not remove the private draft. Please retry deletion.</p>}
          {upload?.intake_provider === "supabase-test" && asset.processing_status === "blocked" && <p className="text-sm text-amber-800">Your file is safely stored and waiting to be virus-scanned. You do not need to upload it again. The preview and the submit button appear here once the scan finishes.</p>}
          {asset.processing_error && <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{asset.processing_error}</p>}
          {editable && uploadProcessingConfigured() && ["failed", "pending", "blocked"].includes(asset.processing_status) && (
            <form action={retryProcessing.bind(null, id)}><Button variant="outline" size="sm" type="submit">Retry processing</Button></form>
          )}
          {asset.status === "uploading" && <form action={deleteDraft.bind(null, id)}><Button variant="ghost" size="sm" type="submit">Delete draft</Button></form>}
        </div>

        <div className="space-y-8">
          <MetadataForm
            assetId={id} categories={categories} aiEnabled={aiConfigured()} canSuggest={ready && editable} disabled={!editable}
            suggestionsLeft={5 - (meta.ai_suggestion_count ?? 0)}
            initial={{
              title: meta.title, description: meta.description ?? "", keywords: (meta.keywords ?? []).join(", "),
              category: slugOf(meta.category_id), secondaryCategory: slugOf(meta.secondary_category_id),
              aiGenerated: meta.ai_generated, containsPeople: meta.contains_people, containsProperty: meta.contains_property,
            }}
          />
          {meta.contains_people && <Releases assetId={id} kind="model" items={(models.data ?? []) as Release[]} editable={editable} />}
          {meta.contains_property && <Releases assetId={id} kind="property" items={(props.data ?? []) as Release[]} editable={editable} />}

          <section className="rounded-md border border-line p-4">
            <h2 className="mb-3 font-medium">Review history</h2>
            {history.error ? <p className="text-sm text-red-700">Review history is temporarily unavailable.</p> : !(history.data ?? []).length ? <p className="text-sm text-navy-500">No review events yet.</p> : <ul className="space-y-3 text-sm">{history.data!.map(e => <li key={e.id} className="border-b border-line pb-2"><p className="font-medium capitalize">{e.decision}{e.reason ? ` · ${e.reason}` : ""}</p><p className="text-navy-500">{new Date(e.created_at).toLocaleString("en")}</p>{e.feedback && <p className="whitespace-pre-wrap">{e.feedback}</p>}</li>)}</ul>}
            {asset.status === "rejected" && <p className="mt-2 text-sm">Correct the issues described above and resubmit for review. For file-quality issues, upload a new asset.</p>}
          </section>
          {editable ? (
            <section className="rounded-md border border-line p-4"><h2 className="mb-3 font-medium">Submit for review</h2>
              {ready ? <SubmitForm assetId={id} /> : <p className="text-sm text-navy-500">Available once file processing has finished successfully.</p>}</section>
          ) : (
            <p className="rounded-md border border-line p-4 text-sm text-navy-700">
              {asset.status === "in_review" ? "Submitted for review. Your asset is not published until approved." : "This asset can no longer be edited."}</p>
          )}
        </div>
      </div>
    </ContributorShell>
  );
}

