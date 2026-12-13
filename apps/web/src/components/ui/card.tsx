import type { HTMLAttributes } from "react";
import { cn } from "@/lib/utils";

export function Card({ className, onClick, role, tabIndex, onKeyDown, ...props }: HTMLAttributes<HTMLDivElement>) {
  const handleKeyDown: HTMLAttributes<HTMLDivElement>["onKeyDown"] = onClick
    ? (event) => {
        onKeyDown?.(event);
        if (!event.defaultPrevented && (event.key === "Enter" || event.key === " ")) {
          event.preventDefault();
          event.currentTarget.click();
        }
      }
    : onKeyDown;

  return (
    <div
      role={role ?? (onClick ? "button" : undefined)}
      tabIndex={tabIndex ?? (onClick ? 0 : undefined)}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      className={cn(
        "rounded-lg border border-[#E2E5E9] bg-white p-5 shadow-[0_1px_2px_rgba(16,24,40,0.04)] sm:p-6",
        onClick && "cursor-pointer transition-colors hover:border-[#86242A]/40",
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("text-lg font-semibold", className)} {...props} />;
}
