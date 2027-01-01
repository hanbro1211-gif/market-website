import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireRole } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { StatusBadge } from "@/components/contributor/status-badge";
import { Button } from "@/components/ui/button";
import { Flash } from "@/components/flash";
import { workerStatus } from "@/lib/admin/worker-status";
import { decideAsset, retryAsset } from "../actions";

export default async function ReviewPage({params,searchParams}: {params:Promise<{id:string}>,searchParams:Promise<{notice?:string;error?:string}>}) {
  const {user,roles}=await requireRole(["admin","moderator"]);
  const {id}=await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const db=await createClient();
  const [asset,meta,previews,upload,ownership,models,properties,history]=await Promise.all([
    db.from("assets").select("id,contributor_id,media_type,original_filename,width,height,status,processing_status,created_at,processing_error").eq("id",id).maybeSingle(),
    db.from("asset_metadata").select("title,description,keywords,category_id,ai_generated,contains_people,contains_property").eq("asset_id",id).maybeSingle(),
    db.from("asset_previews").select("kind,storage_key").eq("asset_id",id),
    db.from("asset_uploads").select("status,scan_status").eq("asset_id",id).maybeSingle(),
    db.from("ownership_declarations").select("declared_owner,third_party_content,declared_at").eq("asset_id",id).maybeSingle(),
    db.from("model_releases").select("holder_name,signed_on").eq("asset_id",id),
    db.from("property_releases").select("holder_name,signed_on").eq("asset_id",id),
    db.from("asset_review_events").select("id,decision,reason,feedback,created_at").eq("asset_id",id).order("id",{ascending:false}),
  ]);
  if(asset.error || meta.error) throw new Error("Review data unavailable");
  if(!asset.data || !meta.data) notFound();
  const a=asset.data,m=meta.data, p=previews.data??[];
  // Route all staff preview delivery through the same authorization gate used by buyers.
  // The endpoint signs only generated branded derivatives, never the private original.
  const image=p.some(x=>x.kind==="preview_image")?`/api/preview/${id}/preview_image`:null;
  const video=p.some(x=>x.kind==="preview_video")?`/api/preview/${id}/preview_video`:null;
  const editable=a.status==="in_review"&&(a.contributor_id!==user.id||roles.includes("admin"));
  const {notice,error}=await searchParams;
  const beat=await db.from("worker_heartbeats").select("last_seen").eq("name","private-media").maybeSingle();
  const workerNote=workerStatus(beat.data?.last_seen);
  return <main className="mx-auto max-w-6xl px-4 py-10">
    <Link href="/admin/moderation" className="text-sm text-accent">← Review queue</Link>
    <div className="my-4 flex items-center gap-3"><h1 className="text-2xl font-semibold">{m.title}</h1><StatusBadge value={a.status}/></div>
    <Flash error={error} notice={notice}/>
    {a.status==="uploading"&&a.processing_status!=="succeeded"&&<div role="status" className="mb-6 rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
      <p className="font-medium">{a.processing_status==="failed"?"Processing failed":"Waiting for scanning and preview generation"}</p>
      <p>{a.processing_error??"Approval unlocks after a clean virus scan and generated previews, and after the contributor submits the asset."} {workerNote}</p>
      {a.processing_status==="failed"&&upload.data?.scan_status!=="infected"&&<form action={retryAsset.bind(null,id)} className="mt-3"><Button size="sm" type="submit">Retry processing</Button></form>}
    </div>}
    {a.status==="uploading"&&a.processing_status==="succeeded"&&<p role="status" className="mb-6 rounded-md border border-line p-4 text-sm">Processing is complete. The contributor now adds details and submits it for review from <Link className="text-accent" href={`/contributor/assets/${id}`}>the asset page</Link>.</p>}
    <div className="grid gap-8 lg:grid-cols-2">
      <section className="space-y-4">
        {image&&<div className="space-y-2"><h2 className="font-medium">Image preview</h2><a href={image} target="_blank" rel="noreferrer" className="block"><img src={image} className="max-h-[70vh] w-full rounded-md bg-black object-contain" alt={`Preview of ${m.title}`}/></a></div>}
        {video&&<div className="space-y-2"><h2 className="font-medium">Video preview</h2><video src={video} poster={image??undefined} controls playsInline preload="metadata" className="max-h-[70vh] w-full rounded-md bg-black"/> </div>}
        {!image&&!video&&<p role="alert" className="rounded-md border border-amber-300 p-8 text-sm">Preview unavailable. Do not approve this submission until its private preview has been generated and can be inspected.</p>}
        <dl className="space-y-2 text-sm">
          <div><dt className="font-medium">Contributor ID</dt><dd className="break-all">{a.contributor_id}</dd></div>
          <div><dt className="font-medium">File</dt><dd>{a.original_filename} · {a.media_type} · {a.width} × {a.height}</dd><dd>Submitted: {a.created_at ? new Date(a.created_at).toLocaleString("en") : "Date unavailable"}</dd></div>
          <div><dt className="font-medium">Processing and scan</dt><dd>{a.processing_status} · {upload.data?.scan_status??"unknown"}</dd></div>
          <div><dt className="font-medium">Ownership</dt><dd>{ownership.data?.declared_owner?"Declared":"Missing"} · Third-party content: {ownership.data?.third_party_content?"yes":"no / unknown"}</dd></div>
          <div><dt className="font-medium">Releases</dt><dd>People: {m.contains_people?"required":"not indicated"}; property: {m.contains_property?"required":"not indicated"}</dd>
            <dd>{models.data?.map(r=><div key={r.holder_name+ r.signed_on}>Model: {r.holder_name} · {r.signed_on}</div>)}</dd><dd>{properties.data?.map(r=><div key={r.holder_name+r.signed_on}>Property: {r.holder_name} · {r.signed_on}</div>)}</dd></div>
        </dl>
        <p className="text-xs text-navy-500">Release records alone are not signed documents; verify actual rights and releases before approving.</p>
      </section>
      <section className="space-y-5">
        <div><h2 className="font-medium">Metadata</h2><p className="text-sm">{m.description||"No description"}</p><p className="mt-2 text-sm">{(m.keywords??[]).join(", ")}</p><p className="mt-2 text-xs text-navy-500">AI generated: {m.ai_generated?"yes":"no"} · Category {m.category_id??"missing"}</p></div>
        {editable&&<div className="space-y-4 rounded-md border border-line p-4">
          <form action={decideAsset.bind(null,id,"approved")} className="space-y-3">
            <label className="block text-sm"><input required type="checkbox" className="mr-2"/>I reviewed the previews, metadata, rights and any required releases.</label>
            <Button disabled={!image||(a.media_type==="video"&&!video)||upload.data?.scan_status!=="clean"||a.processing_status!=="succeeded"} type="submit">Approve and publish</Button>
          </form>
          <form action={decideAsset.bind(null,id,"rejected")} className="space-y-3 border-t border-line pt-4">
            <label className="block text-sm font-medium">Rejection reason<select name="reason" required className="mt-1 w-full rounded border border-line p-2"><option value="">Choose a reason</option>{["Technical quality","Metadata","Copyright or licensing","Release documentation","Content policy","AI-generated content prohibited","Other"].map(x=><option key={x}>{x}</option>)}</select></label>
            <label className="block text-sm font-medium">Feedback to contributor<textarea name="feedback" required maxLength={1500} rows={4} className="mt-1 w-full rounded border border-line p-2"/></label>
            <Button type="submit" variant="outline">Reject and return for changes</Button>
          </form>
        </div>}
        <h2 className="font-medium">Review history</h2>
        {history.error?<p role="alert">History is unavailable.</p>:<ul className="space-y-3 text-sm">{(history.data??[]).map(e=><li key={e.id} className="border-b border-line pb-2"><p className="font-medium capitalize">{e.decision}{e.reason?` · ${e.reason}`:""}</p><p className="text-navy-500">{new Date(e.created_at).toLocaleString("en")}</p>{e.feedback&&<p className="whitespace-pre-wrap">{e.feedback}</p>}</li>)}</ul>}
      </section>
    </div>
  </main>;
}
