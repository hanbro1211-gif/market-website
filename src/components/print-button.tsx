"use client";
export function PrintButton() {
  return <button onClick={() => window.print()} className="rounded-md border border-line px-3 py-1.5 text-sm print:hidden">Print / save as PDF</button>;
}
