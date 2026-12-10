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
      className={cn("rounded-2xl border border-navy/10 bg-white p-4 shadow-sm sm:p-6", onClick && "cursor-pointer", className)}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("text-lg font-semibold", className)} {...props} />;
}
