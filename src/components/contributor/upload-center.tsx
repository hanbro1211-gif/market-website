"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ACCEPT_ATTR, formatBytes, specFor } from "@/lib/uploads/config";
import { abortUpload, completeUpload, initUpload, signPart } from "@/app/contributor/actions";

type Phase = "queued" | "uploading" | "paused" | "finishing" | "done" | "error" | "canceled";
interface Item { id: string; file: File; phase: Phase; progress: number; error?: string; assetId?: string; queued?: boolean }
interface Ctl { paused: boolean; canceled: boolean; xhrs: Set<XMLHttpRequest>; waiters: (() => void)[] }

const CONCURRENCY = 3;
const MAX_ATTEMPTS = 3;

function putPart(url: string, blob: Blob, ctl: Ctl, onProgress: (loaded: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    ctl.xhrs.add(xhr);
    xhr.open("PUT", url);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      ctl.xhrs.delete(xhr);
      const etag = xhr.getResponseHeader("ETag");
      if (xhr.status >= 200 && xhr.status < 300 && etag) resolve(etag);
      else reject(new Error(xhr.status === 200 || xhr.status === 204 ? "Storage CORS must expose the ETag header." : `Storage returned ${xhr.status}`));
    };
    xhr.onerror = () => { ctl.xhrs.delete(xhr); reject(new Error("Network error")); };
    xhr.onabort = () => { ctl.xhrs.delete(xhr); reject(new Error("aborted")); };
    xhr.send(blob);
  });
}

export function UploadCenter() {
  const [items, setItems] = useState<Item[]>([]);
  const ctls = useRef(new Map<string, Ctl>());
  const [dragging, setDragging] = useState(false);

  const patch = useCallback((id: string, p: Partial<Item>) => setItems((cur) => cur.map((i) => (i.id === id ? { ...i, ...p } : i))), []);

  const run = useCallback(async (item: Item) => {
    const ctl: Ctl = { paused: false, canceled: false, xhrs: new Set(), waiters: [] };
    ctls.current.set(item.id, ctl);
    const { file } = item;
    patch(item.id, { phase: "uploading", progress: 0, error: undefined });

    const init = await initUpload({ filename: file.name, size: file.size });
    if (!init.ok) return patch(item.id, { phase: "error", error: init.error });
    patch(item.id, { assetId: init.assetId });

    const loaded = new Map<number, number>();
    const report = () => patch(item.id, { progress: Math.min(99, Math.round(([...loaded.values()].reduce((a, b) => a + b, 0) / file.size) * 100)) });
    const etags: { PartNumber: number; ETag: string }[] = [];
    const queue = Array.from({ length: init.partCount }, (_, i) => i + 1);
    let failure: string | null = null;

    const waitIfPaused = async () => { while (ctl.paused && !ctl.canceled) await new Promise<void>((r) => { ctl.waiters.push(r); }); };

    const worker = async () => {
      while (!ctl.canceled && !failure) {
        await waitIfPaused();
        const n = queue.shift();
        if (!n) return;
        const blob = file.slice((n - 1) * init.partSize, Math.min(n * init.partSize, file.size));
        let done = false;
        for (let attempt = 1; attempt <= MAX_ATTEMPTS && !done && !ctl.canceled; attempt++) {
          try {
            const signed = await signPart(init.assetId, n);
            if (!signed.ok) throw new Error(signed.error);
            const etag = await putPart(signed.url, blob, ctl, (l) => { loaded.set(n, l); report(); });
            loaded.set(n, blob.size); report();
            etags.push({ PartNumber: n, ETag: etag });
            done = true;
          } catch (e) {
            loaded.set(n, 0);
            if (ctl.canceled) return;
            if (attempt === MAX_ATTEMPTS) failure = e instanceof Error ? e.message : "Upload failed";
            else await new Promise((r) => setTimeout(r, 800 * 2 ** attempt));
          }
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, init.partCount) }, worker));

    if (ctl.canceled) return; // cancelUpload already cleaned up
    if (failure) {
      await abortUpload(init.assetId);
      return patch(item.id, { phase: "error", error: failure });
    }
    patch(item.id, { phase: "finishing", progress: 100 });
    const res = await completeUpload(init.assetId, etags);
    patch(item.id, res.ok ? { phase: "done", queued: res.queued } : { phase: "error", error: res.error });
  }, [patch]);

  function add(files: FileList | File[]) {
    const next: Item[] = [];
    for (const file of Array.from(files)) {
      const spec = specFor(file.name);
      const id = crypto.randomUUID();
      if (!spec) next.push({ id, file, phase: "error", progress: 0, error: "Unsupported file type." });
      else if (file.size > spec.maxBytes) next.push({ id, file, phase: "error", progress: 0, error: `Too large (limit ${formatBytes(spec.maxBytes)}).` });
      else next.push({ id, file, phase: "queued", progress: 0 });
    }
    setItems((cur) => [...cur, ...next]);
    // Start sequentially per file to keep server load predictable.
    (async () => { for (const it of next) if (it.phase === "queued") await run(it); })();
  }

  const togglePause = (id: string) => {
    const c = ctls.current.get(id); if (!c) return;
    c.paused = !c.paused;
    patch(id, { phase: c.paused ? "paused" : "uploading" });
    if (!c.paused) c.waiters.splice(0).forEach((w) => w());
  };
  const cancel = async (it: Item) => {
    const c = ctls.current.get(it.id);
    if (c) { c.canceled = true; c.waiters.splice(0).forEach((w) => w()); c.xhrs.forEach((x) => x.abort()); }
    patch(it.id, { phase: "canceled" });
    if (it.assetId) await abortUpload(it.assetId);
  };

  return (
    <div>
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); add(e.dataTransfer.files); }}
        className={`rounded-md border-2 border-dashed p-10 text-center ${dragging ? "border-accent bg-blue-50" : "border-line"}`}
      >
        <p className="font-medium">Drag and drop files here</p>
        <p className="mt-1 text-sm text-navy-500">JPEG, PNG, WebP, TIFF, SVG, MP4, MOV</p>
        <label className="mt-4 inline-block cursor-pointer rounded-md bg-navy-950 px-4 py-2 text-sm font-medium text-white hover:bg-navy-700">
          Choose files
          <input type="file" multiple accept={ACCEPT_ATTR} className="sr-only" onChange={(e) => { if (e.target.files) add(e.target.files); e.target.value = ""; }} />
        </label>
      </div>

      {items.length > 0 && (
        <ul className="mt-6 divide-y divide-line rounded-md border border-line">
          {items.map((it) => (
            <li key={it.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{it.file.name} <span className="font-normal text-navy-500">· {formatBytes(it.file.size)}</span></p>
                {(it.phase === "uploading" || it.phase === "paused" || it.phase === "finishing") && (
                  <div className="mt-2 h-1.5 overflow-hidden rounded bg-gray-100" role="progressbar" aria-valuenow={it.progress} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full bg-accent transition-all" style={{ width: `${it.progress}%` }} />
                  </div>
                )}
                {it.error && <p role="alert" className="mt-1 text-red-600">{it.error}</p>}
                {it.phase === "done" && (
                  <p className="mt-1 text-navy-500">Uploaded. {it.queued ? "Processing has started." : "Processing could not be queued (background jobs not configured); retry from the asset page."}{" "}
                    <Link className="text-accent" href={`/contributor/assets/${it.assetId}`}>Edit details →</Link></p>
                )}
              </div>
              <span className="text-xs capitalize text-navy-500">{it.phase === "finishing" ? "verifying…" : it.phase === "uploading" ? `${it.progress}%` : it.phase}</span>
              {(it.phase === "uploading" || it.phase === "paused") && (
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => togglePause(it.id)}>{it.phase === "paused" ? "Resume" : "Pause"}</Button>
                  <Button size="sm" variant="ghost" onClick={() => cancel(it)}>Cancel</Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-xs text-navy-500">Pause and resume work while this page stays open. If you close the tab mid-upload, the draft is discarded and you can start it again.</p>
    </div>
  );
}
