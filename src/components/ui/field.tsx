import * as React from "react";
import { cn } from "@/lib/utils";

export function Field({ label, id, className, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; id: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium text-navy-900">{label}</label>
      <input id={id} name={id} className={cn("h-10 w-full rounded-md border border-line px-3 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20", className)} {...props} />
    </div>
  );
}
