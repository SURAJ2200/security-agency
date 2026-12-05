import type { InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "flex h-11 w-full rounded-md border border-navy/15 bg-white px-3 text-sm outline-none ring-royal/40 placeholder:text-slategray focus:ring-2",
        className,
      )}
      {...props}
    />
  );
}
