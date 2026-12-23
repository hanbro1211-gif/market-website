const STATUS: Record<string, [string, string]> = {
  uploading: ["Draft", "bg-gray-100 text-navy-700"],
  processing: ["Processing", "bg-blue-50 text-blue-800"],
  in_review: ["In review", "bg-amber-50 text-amber-900"],
  approved: ["Approved", "bg-green-50 text-green-800"],
  rejected: ["Rejected", "bg-red-50 text-red-800"],
  suspended: ["Suspended", "bg-red-50 text-red-800"],
  withdrawn: ["Withdrawn", "bg-gray-100 text-navy-700"],
  pending: ["Queued", "bg-gray-100 text-navy-700"],
  running: ["Processing…", "bg-blue-50 text-blue-800"],
  succeeded: ["Ready", "bg-green-50 text-green-800"],
  failed: ["Failed", "bg-red-50 text-red-800"],
  blocked: ["Waiting for worker", "bg-amber-50 text-amber-900"],
};

export function StatusBadge({ value }: { value: string }) {
  const [label, cls] = STATUS[value] ?? [value, "bg-gray-100 text-navy-700"];
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${cls}`}>{label}</span>;
}
