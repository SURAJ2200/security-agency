import { Suspense, type ReactNode } from "react";
import { PageSkeleton } from "@/components/ui/skeleton";

export function PageLoadingBoundary({
  children,
  reserveViewport = false,
  variant = "public",
}: {
  children: ReactNode;
  reserveViewport?: boolean;
  variant?: "public" | "dashboard" | "table" | "form" | "article" | "list";
}) {
  return (
    <Suspense fallback={<PageSkeleton variant={variant} reserveViewport={reserveViewport} />}>
      {children}
    </Suspense>
  );
}
