import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Badge({
  className,
  variant = "default",
  ...props
}: HTMLAttributes<HTMLSpanElement> & {
  variant?: "default" | "success" | "warning" | "danger";
}) {
  const styles = {
    default: "bg-[#86242A]/10 text-[#86242A]",
    success: "bg-[#287A45]/15 text-[#287A45]",
    warning: "bg-[#C5A45D]/20 text-[#6E5922]",
    danger: "bg-[#B42318]/15 text-[#B42318]",
  } as const;
  return (
    <span
      className={cn(
        "inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold",
        styles[variant],
        className,
      )}
      {...props}
    />
  );
}
