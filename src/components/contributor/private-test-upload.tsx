"use client";
import Link from "next/link";
import { useState, useRef } from "react";
import { createClient } from "@/lib/supabase/client";
import { ACCEPT_ATTR, formatBytes, specFor } from "@/lib/uploads/config";
import { privateTestSizeLimit, TEST_ORIGINALS_BUCKET } from "@/lib/uploads/private-test";

type Item = { name: string; status: string; assetId?: string; error?: string };
const friendly = (message?: string) => message?.match(/^upload: (.+)$/)?.[1] ?? "Upload could not be completed. Open My assets to retry or delete the draft.";

export function PrivateTestUpload() {
  const [items, setItems] = useState<Item[]>([]);
  const active = useRef(false);
  const [busy, setBusy] = useState(false);
  async function add(files: File[]) {
    if (active.current || !files.length) return;
    active.current = true;
    setBusy(true);
    const supabase = createClient();
    try {
      for (const file of files) {
        const spec = specFor(file.name);
        let assetId: string | undefined;
        const append = (item: Omit<Item,"name">) => setItems(prev => [...prev, {name:file.name,...item}]);
        if (!spec || file.size < 1 || file.size > privateTestSizeLimit(spec.ext)) {
          append({status:"Rejected",error: spec ? "File exceeds the test size limit of " + formatBytes(privateTestSizeLimit(spec.ext)) : "Unsupported file type."});
          continue;
        }
        try {
          const {data,error} = await supabase.rpc("begin_private_test_upload",{p_filename:file.name,p_size:file.size});
          const draft = Array.isArray(data) ? data[0] : null;
          if (error || !draft) { append({status:"Not uploaded",error:friendly(error?.message)}); continue; }
          assetId = draft.asset_id;
          append({status:"Uploading privately…",assetId});
          const patch = (item: Partial<Item>) => setItems(prev => prev.map(i => i.assetId===assetId ? {...i,...item}:i));
          const {error: uploadError} = await supabase.storage.from(TEST_ORIGINALS_BUCKET).upload(draft.storage_key,file,{contentType:draft.content_type,upsert:false});
          if (uploadError) { patch({status:"Upload failed",error:"Storage did not accept this upload. Delete the draft and try again."}); continue; }
          const {error: finishError} = await supabase.rpc("finish_private_test_upload",{p_asset:assetId});
          if (finishError) { patch({status:"Verification pending",error:friendly(finishError.message)}); continue; }
          patch({status:"Stored privately · waiting for processing"});
        } catch {
          if (assetId) setItems(prev=>prev.map(i=>i.assetId===assetId?{...i,status:"Interrupted",error:"See My assets for the saved draft."}:i));
          else append({status:"Interrupted",error:"Please try again."});
        }
      }
    } finally { active.current=false; setBusy(false); }
  }
  return <div>
    <div className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 mb-4">
      Your files are stored privately, then virus-scanned and given watermarked previews before you can submit them. This can take a while if the scanner is offline; do not upload the same file again. Limits: 50 MB per file (SVG 10 MB), three files per contributor (administrators: no count limit), 600 MB shared storage.
      <p className="mt-2 font-medium">Upload only your own work. Files downloaded or licensed from Shutterstock, Adobe Stock, Getty or any other stock site are not allowed, even if you paid for them.</p>
    </div>
    <label className="block cursor-pointer rounded-md border-2 border-dashed border-line p-10 text-center" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void add(Array.from(e.dataTransfer.files));}}>
      <span className="font-medium">{busy?"Uploading files…":"Drop files here or choose files"}</span>
      <p className="mt-1 text-sm text-navy-500">JPEG, PNG, WebP, TIFF, SVG, MP4, MOV</p>
      <input className="sr-only" type="file" accept={ACCEPT_ATTR} multiple disabled={busy} onChange={e=>{void add(Array.from(e.target.files??[]));e.target.value="";}}/>
    </label>
    <ul className="mt-5 divide-y divide-line">{items.map((item,i)=><li className="p-3 text-sm" key={i}><b>{item.name}</b><p role="status">{item.status}</p>{item.error&&<p role="alert" className="text-red-700">{item.error}</p>}{item.assetId&&<Link href={`/contributor/assets/${item.assetId}`} className="text-accent">Open draft</Link>}</li>)}</ul>
  </div>;
}
