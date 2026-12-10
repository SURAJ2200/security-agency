import type { TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "flex min-h-28 w-full rounded-md border border-[#E2E5E9] bg-white px-3 py-2.5 text-sm text-[#222222] outline-none placeholder:text-[#6B7280] focus:border-[#8B252B] focus:ring-2 focus:ring-[#8B252B]/20",
        className,
      )}
      {...props}
    />
  );
}
