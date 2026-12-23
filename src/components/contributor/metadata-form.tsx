"use client";

import { useActionState, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { saveMetadata, suggestMetadataAction } from "@/app/contributor/actions";

export interface MetaValues {
  title: string; description: string; keywords: string; category: string; secondaryCategory: string;
  aiGenerated: boolean; containsPeople: boolean; containsProperty: boolean;
}

const input = "w-full rounded-md border border-line px-3 py-2 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20";

export function MetadataForm({ assetId, initial, categories, aiEnabled, canSuggest, disabled, suggestionsLeft }: {
  assetId: string; initial: MetaValues; categories: { slug: string; name: string }[];
  aiEnabled: boolean; canSuggest: boolean; disabled: boolean; suggestionsLeft: number;
}) {
  const [v, setV] = useState(initial);
  const [state, action, pending] = useActionState(saveMetadata.bind(null, assetId), undefined);
  const [aiMsg, setAiMsg] = useState<string | null>(null);
  const [aiPending, startAi] = useTransition();
  const set = <K extends keyof MetaValues>(k: K, val: MetaValues[K]) => setV((cur) => ({ ...cur, [k]: val }));

  function suggest() {
    setAiMsg(null);
    startAi(async () => {
      const r = await suggestMetadataAction(assetId);
      if (!r.ok) return setAiMsg(r.error);
      const s = r.suggestion;
      setV((cur) => ({ ...cur, title: s.title || cur.title, description: s.description || cur.description, keywords: s.keywords.join(", ") || cur.keywords, category: s.category ?? cur.category }));
      setAiMsg("Suggestions filled in. Review and edit them, then save: nothing is saved until you do.");
    });
  }

  return (
    <form action={action} className="space-y-4">
      <fieldset disabled={disabled} className="space-y-4">
        {aiEnabled && canSuggest && (
          <div className="flex items-center gap-3">
            <Button type="button" variant="outline" size="sm" onClick={suggest} disabled={aiPending || suggestionsLeft < 1}>{aiPending ? "Thinking…" : "Suggest with AI"}</Button>
            <span className="text-xs text-navy-500">{suggestionsLeft} suggestion{suggestionsLeft === 1 ? "" : "s"} left for this asset</span>
          </div>
        )}
        {aiMsg && <p role="status" className="text-sm text-navy-700">{aiMsg}</p>}

        <div><label htmlFor="title" className="mb-1 block text-sm font-medium">Title</label>
          <input id="title" name="title" value={v.title} onChange={(e) => set("title", e.target.value)} maxLength={200} required className={input} /></div>
        <div><label htmlFor="description" className="mb-1 block text-sm font-medium">Description</label>
          <textarea id="description" name="description" value={v.description} onChange={(e) => set("description", e.target.value)} maxLength={2000} rows={3} className={input} /></div>
        <div><label htmlFor="keywords" className="mb-1 block text-sm font-medium">Keywords <span className="font-normal text-navy-500">(comma-separated, at least 5)</span></label>
          <textarea id="keywords" name="keywords" value={v.keywords} onChange={(e) => set("keywords", e.target.value)} rows={2} className={input} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label htmlFor="category" className="mb-1 block text-sm font-medium">Category</label>
            <select id="category" name="category" value={v.category} onChange={(e) => set("category", e.target.value)} required className={input}>
              <option value="">Choose…</option>{categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></div>
          <div><label htmlFor="secondaryCategory" className="mb-1 block text-sm font-medium">Secondary category <span className="font-normal text-navy-500">(optional)</span></label>
            <select id="secondaryCategory" name="secondaryCategory" value={v.secondaryCategory} onChange={(e) => set("secondaryCategory", e.target.value)} className={input}>
              <option value="">None</option>{categories.map((c) => <option key={c.slug} value={c.slug}>{c.name}</option>)}</select></div>
        </div>
        <div className="space-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" name="aiGenerated" checked={v.aiGenerated} onChange={(e) => set("aiGenerated", e.target.checked)} /> This work is AI-generated or AI-assisted (must be disclosed)</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="containsPeople" checked={v.containsPeople} onChange={(e) => set("containsPeople", e.target.checked)} /> Contains identifiable people (model release required)</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="containsProperty" checked={v.containsProperty} onChange={(e) => set("containsProperty", e.target.checked)} /> Contains private property or protected works (property release required)</label>
        </div>
        {state?.error && <p role="alert" className="text-sm text-red-600">{state.error}</p>}
        {state?.message && <p role="status" className="text-sm text-green-700">{state.message}</p>}
        <Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save details"}</Button>
      </fieldset>
    </form>
  );
}
