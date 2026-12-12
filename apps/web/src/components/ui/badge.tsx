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
    default: "bg-[#8B252B]/10 text-[#8B252B]",
    success: "bg-[#287A45]/15 text-[#287A45]",
    warning: "bg-[#B69A58]/20 text-[#6E5922]",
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
