export function InfoPage({ title, draft = false, children }: { title: string; draft?: boolean; children: React.ReactNode }) {
  return (
    <article className="mx-auto max-w-3xl px-4 py-14 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
      {draft && (
        <p role="note" className="mt-4 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          Draft outline only. This is not a legal document and must be reviewed and replaced by qualified counsel before launch.
        </p>
      )}
      <div className="mt-6 space-y-4 text-sm leading-relaxed text-navy-700">{children}</div>
    </article>
  );
}
