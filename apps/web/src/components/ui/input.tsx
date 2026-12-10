import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "flex h-11 w-full rounded-md border border-[#E2E5E9] bg-white px-3 text-sm text-[#222222] outline-none placeholder:text-[#6B7280] focus:border-[#8B252B] focus:ring-2 focus:ring-[#8B252B]/20",
        className,
      )}
      {...props}
    />
  );
}
