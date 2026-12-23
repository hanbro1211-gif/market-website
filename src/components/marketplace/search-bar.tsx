"use client";

import { useEffect, useId, useState } from "react";

export function SearchBar({ defaultValue = "", large = false }: { defaultValue?: string; large?: boolean }) {
  const [value, setValue] = useState(defaultValue);
  const [terms, setTerms] = useState<string[]>([]);
  const listId = useId();

  useEffect(() => {
    const q = value.trim();
    if (q.length < 2) { setTerms([]); return; }
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/suggest?q=${encodeURIComponent(q)}`, { signal: ctrl.signal });
        if (r.ok) setTerms(((await r.json()) as { terms: string[] }).terms);
      } catch { /* aborted or offline */ }
    }, 200);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [value]);

  return (
    <form action="/search" role="search" className="flex w-full">
      <label htmlFor={listId + "-in"} className="sr-only">Search images, video and vectors</label>
      <input
        id={listId + "-in"} name="q" type="search" list={listId} value={value} maxLength={100}
        onChange={(e) => setValue(e.target.value)} autoComplete="off" placeholder="Search images, video, vectors…"
        className={`w-full rounded-l-md border border-r-0 border-line px-4 focus:border-accent focus:outline-none ${large ? "h-14 text-base" : "h-10 text-sm"}`}
      />
      <datalist id={listId}>{terms.map((t) => <option key={t} value={t} />)}</datalist>
      <button type="submit" className={`rounded-r-md bg-navy-950 px-5 font-medium text-white hover:bg-navy-700 ${large ? "h-14" : "h-10 text-sm"}`}>Search</button>
    </form>
  );
}
