import type { TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "flex min-h-28 w-full rounded-md border border-navy/15 bg-white px-3 py-2 text-sm outline-none ring-royal/40 placeholder:text-slategray focus:ring-2",
        className,
      )}
      {...props}
    />
  );
}
