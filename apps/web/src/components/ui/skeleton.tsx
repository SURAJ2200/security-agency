import { Loader2, RefreshCw } from "lucide-react";
import { useEffect, useState, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const RADIUS_CLASSES = {
  none: "rounded-none",
  sm: "rounded-[4px]",
  md: "rounded-md",
  lg: "rounded-lg",
  xl: "rounded-xl",
  full: "rounded-full",
} as const;

const ASPECT_CLASSES = {
  auto: "",
  "1/1": "aspect-square",
  "4/3": "aspect-[4/3]",
  "16/9": "aspect-[16/9]",
  "16/10": "aspect-[16/10]",
  "3/2": "aspect-[3/2]",
} as const;

export type SkeletonRadius = keyof typeof RADIUS_CLASSES;
export type SkeletonAnimation = "pulse" | "shimmer" | "none";

export interface SkeletonProps extends HTMLAttributes<HTMLDivElement> {
  radius?: SkeletonRadius;
  animation?: SkeletonAnimation;
  decorative?: boolean;
}

/**
 * Accessible base skeleton primitive compatible with light, dark, and reduced-motion preferences.
 */
export function Skeleton({
  className,
  radius = "md",
  animation = "pulse",
  decorative = true,
  ...props
}: SkeletonProps) {
  const animClass =
    animation === "shimmer"
      ? "rc-skeleton-shimmer"
      : animation === "pulse"
        ? "animate-pulse"
        : "";

  return (
    <div
      aria-hidden={decorative ? "true" : props["aria-hidden"]}
      {...props}
      className={cn(
        "bg-[#E5E7EB]/85 dark:bg-white/10",
        RADIUS_CLASSES[radius],
        animClass,
        className,
      )}
    />
  );
}

/**
 * Prevents brief (<150ms) skeleton flicker while letting callers reserve container geometry immediately.
 */
export function useDelayedLoading(loading: boolean, delayMs = 150): boolean {
  const [visible, setVisible] = useState(delayMs <= 0 ? loading : false);

  useEffect(() => {
    if (!loading) {
      const resetTimer = window.setTimeout(() => setVisible(false), 0);
      return () => window.clearTimeout(resetTimer);
    }
    if (delayMs <= 0) {
      const immediateTimer = window.setTimeout(() => setVisible(true), 0);
      return () => window.clearTimeout(immediateTimer);
    }
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [loading, delayMs]);

  return loading && visible;
}

export function TextSkeleton({
  lines = 3,
  lastLineWidth = "w-2/3",
  className,
  lineClassName,
  animation = "pulse",
}: {
  lines?: number;
  lastLineWidth?: string;
  className?: string;
  lineClassName?: string;
  animation?: SkeletonAnimation;
}) {
  return (
    <div data-skeleton="" aria-hidden="true" className={cn("space-y-2.5", className)}>
      {Array.from({ length: Math.max(1, lines) }).map((_, i) => (
        <Skeleton
          key={i}
          animation={animation}
          className={cn(
            "h-3.5",
            i === lines - 1 && lines > 1 ? lastLineWidth : "w-full",
            lineClassName,
          )}
        />
      ))}
    </div>
  );
}

export function ImageSkeleton({
  aspectRatio = "16/10",
  radius = "md",
  className,
  animation = "shimmer",
}: {
  aspectRatio?: keyof typeof ASPECT_CLASSES;
  radius?: SkeletonRadius;
  className?: string;
  animation?: SkeletonAnimation;
}) {
  return (
    <Skeleton
      radius={radius}
      animation={animation}
      className={cn("w-full bg-[#ECEAE4] dark:bg-white/10", ASPECT_CLASSES[aspectRatio], className)}
    />
  );
}

export function CardSkeleton({
  withImage = false,
  aspectRatio = "16/10",
  lines = 3,
  className,
}: {
  withImage?: boolean;
  aspectRatio?: keyof typeof ASPECT_CLASSES;
  lines?: number;
  className?: string;
}) {
  return (
    <div
      data-skeleton=""
      aria-hidden="true"
      className={cn(
        "flex flex-col overflow-hidden rounded-[6px] border border-[#DEDEDA] bg-white dark:border-white/10 dark:bg-slate-900/60",
        className,
      )}
    >
      {withImage && <ImageSkeleton aspectRatio={aspectRatio} radius="none" />}
      <div className="flex-1 space-y-3 p-5">
        <Skeleton className="h-3 w-24" radius="sm" />
        <Skeleton className="h-5 w-4/5" />
        <TextSkeleton lines={lines} />
      </div>
    </div>
  );
}

export function ListSkeleton({
  rows = 4,
  withAvatar = false,
  withAction = false,
  className,
}: {
  rows?: number;
  withAvatar?: boolean;
  withAction?: boolean;
  className?: string;
}) {
  return (
    <div
      data-skeleton=""
      role="status"
      aria-busy="true"
      aria-label="Loading list"
      className={cn("space-y-3", className)}
    >
      {Array.from({ length: Math.max(1, rows) }).map((_, i) => (
        <div
          key={i}
          aria-hidden="true"
          className="flex items-center justify-between gap-3 rounded-lg border border-[#E2E5E9] bg-white p-3.5 dark:border-white/10 dark:bg-slate-900/60"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {withAvatar && <Skeleton className="h-10 w-10 shrink-0" radius="full" />}
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-2/5 max-w-[220px]" />
              <Skeleton className="h-3 w-4/5 max-w-[360px]" />
            </div>
          </div>
          {withAction && <Skeleton className="h-8 w-20 shrink-0" radius="sm" />}
        </div>
      ))}
      <span className="sr-only">Loading content</span>
    </div>
  );
}

export function TableSkeleton({
  rows = 5,
  columns = 5,
  showHeader = true,
  className,
}: {
  rows?: number;
  columns?: number;
  showHeader?: boolean;
  className?: string;
}) {
  const safeCols = Math.max(1, Math.min(columns, 8));
  const widthPattern = ["w-28", "w-36", "w-24", "w-32", "w-20", "w-28", "w-24", "w-16"];

  if (!showHeader) {
    return (
      <>
        {Array.from({ length: Math.max(1, rows) }).map((_, rIdx) => (
          <tr key={rIdx} data-skeleton="" aria-hidden="true">
            {Array.from({ length: columns }).map((__, cIdx) => (
              <td key={cIdx} className="px-3 py-3">
                <Skeleton className={cn("h-4", widthPattern[cIdx % widthPattern.length])} />
              </td>
            ))}
          </tr>
        ))}
      </>
    );
  }

  return (
    <div
      data-skeleton=""
      role="status"
      aria-busy="true"
      aria-label="Loading table"
      className={cn(
        "overflow-hidden rounded-xl border border-[#E2E5E9] bg-white dark:border-white/10 dark:bg-slate-900/60",
        className,
      )}
    >
      <div aria-hidden="true" className="grid gap-3 border-b border-[#E2E5E9] bg-[#F8FAFC] px-4 py-3 dark:border-white/10 dark:bg-white/5"
        style={{ gridTemplateColumns: `repeat(${safeCols}, minmax(0, 1fr))` }}
      >
        {Array.from({ length: safeCols }).map((_, i) => (
          <Skeleton key={i} className="h-3.5 w-3/4" />
        ))}
      </div>
      <div aria-hidden="true" className="divide-y divide-[#E2E5E9] dark:divide-white/10">
        {Array.from({ length: Math.max(1, rows) }).map((_, rIdx) => (
          <div
            key={rIdx}
            className="grid items-center gap-3 px-4 py-3.5"
            style={{ gridTemplateColumns: `repeat(${safeCols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: safeCols }).map((__, cIdx) => (
              <Skeleton
                key={cIdx}
                className={cn("h-4", widthPattern[(rIdx + cIdx) % widthPattern.length])}
              />
            ))}
          </div>
        ))}
      </div>
      <span className="sr-only">Loading table data</span>
    </div>
  );
}

export function ChartSkeleton({
  heightClass = "h-56",
  titleWidth = "w-44",
  className,
}: {
  heightClass?: string;
  titleWidth?: string;
  className?: string;
}) {
  const barHeights = ["h-[42%]", "h-[68%]", "h-[54%]", "h-[82%]", "h-[60%]", "h-[74%]", "h-[48%]"];
  return (
    <div
      data-skeleton=""
      aria-hidden="true"
      className={cn(
        "rounded-xl border border-[#E2E5E9] bg-white p-4 sm:p-5 dark:border-white/10 dark:bg-slate-900/60",
        className,
      )}
    >
      <Skeleton className={cn("mb-4 h-5", titleWidth)} />
      <div className={cn("flex items-end gap-2.5 border-b border-[#E2E5E9] px-2 pb-2 dark:border-white/10", heightClass)}>
        {barHeights.map((h, i) => (
          <Skeleton key={i} className={cn("flex-1", h)} radius="sm" animation="shimmer" />
        ))}
      </div>
      <div className="mt-2.5 flex justify-between gap-2">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-3 w-12" />
        ))}
      </div>
    </div>
  );
}

export function DashboardSkeleton({
  metrics = 4,
  charts = 2,
  rows = 4,
  className,
}: {
  metrics?: number;
  charts?: number;
  rows?: number;
  className?: string;
}) {
  return (
    <div
      data-skeleton=""
      role="status"
      aria-busy="true"
      aria-label="Loading dashboard"
      className={cn("space-y-6", className)}
    >
      <div aria-hidden="true" className="flex flex-col gap-2 border-b border-[#E2E5E9] pb-4 dark:border-white/10">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>

      {metrics > 0 && (
        <div aria-hidden="true" className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: metrics }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-[#E2E5E9] bg-white p-4 dark:border-white/10 dark:bg-slate-900/60"
            >
              <Skeleton className="h-3 w-24" />
              <Skeleton className="mt-3 h-7 w-16" />
              <Skeleton className="mt-2 h-3 w-28" />
            </div>
          ))}
        </div>
      )}

      {charts > 0 && (
        <div className={cn("grid gap-4", charts > 1 ? "lg:grid-cols-2" : "")}>
          {Array.from({ length: charts }).map((_, i) => (
            <ChartSkeleton key={i} />
          ))}
        </div>
      )}

      {rows > 0 && <ListSkeleton rows={rows} />}
      <span className="sr-only">Loading dashboard</span>
    </div>
  );
}

export function FormSkeleton({
  fields = 6,
  columns = 2,
  withSubmit = true,
  className,
}: {
  fields?: number;
  columns?: 1 | 2;
  withSubmit?: boolean;
  className?: string;
}) {
  return (
    <div
      data-skeleton=""
      role="status"
      aria-busy="true"
      aria-label="Loading form"
      className={cn(
        "space-y-5 rounded-xl border border-[#E2E5E9] bg-white p-5 sm:p-6 dark:border-white/10 dark:bg-slate-900/60",
        className,
      )}
    >
      <div aria-hidden="true" className="space-y-2 border-b border-[#E2E5E9] pb-3 dark:border-white/10">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="h-3.5 w-72 max-w-full" />
      </div>
      <div
        aria-hidden="true"
        className={cn("grid gap-4", columns === 2 ? "sm:grid-cols-2" : "grid-cols-1")}
      >
        {Array.from({ length: fields }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3.5 w-28" />
            <Skeleton className="h-11 w-full" radius="md" />
          </div>
        ))}
      </div>
      {withSubmit && (
        <div aria-hidden="true" className="flex justify-end gap-2 pt-2">
          <Skeleton className="h-10 w-24" radius="md" />
          <Skeleton className="h-10 w-36" radius="md" />
        </div>
      )}
      <span className="sr-only">Loading form</span>
    </div>
  );
}

export function ArticleSkeleton({ className }: { className?: string }) {
  return (
    <div
      data-skeleton=""
      role="status"
      aria-busy="true"
      aria-label="Loading article"
      className={cn("space-y-6", className)}
    >
      <div aria-hidden="true" className="space-y-3">
        <Skeleton className="h-4 w-32" radius="sm" />
        <Skeleton className="h-9 w-5/6 max-w-2xl" />
        <div className="flex flex-wrap gap-3 pt-1">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-4 w-28" />
        </div>
      </div>
      <ImageSkeleton aspectRatio="16/9" radius="md" />
      <TextSkeleton lines={5} lastLineWidth="w-4/5" />
      <Skeleton aria-hidden="true" className="h-6 w-64" />
      <TextSkeleton lines={4} lastLineWidth="w-3/5" />
      <span className="sr-only">Loading article content</span>
    </div>
  );
}

export function PageSkeleton({
  variant = "public",
  reserveViewport = false,
  className,
}: {
  variant?: "public" | "dashboard" | "table" | "form" | "article" | "list";
  reserveViewport?: boolean;
  className?: string;
}) {
  const wrapperClass = cn(
    "mx-auto w-full max-w-7xl px-4 py-6 sm:px-6",
    reserveViewport && "min-h-[70dvh]",
    className,
  );

  if (variant === "dashboard") {
    return (
      <div className={wrapperClass}>
        <DashboardSkeleton />
      </div>
    );
  }

  if (variant === "table") {
    return (
      <div className={wrapperClass} data-skeleton="" aria-busy="true" role="status">
        <div aria-hidden="true" className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-7 w-48" />
            <Skeleton className="h-4 w-72 max-w-full" />
          </div>
          <Skeleton className="h-10 w-32" />
        </div>
        <TableSkeleton rows={6} columns={5} />
        <span className="sr-only">Loading page</span>
      </div>
    );
  }

  if (variant === "form") {
    return (
      <div className={cn("mx-auto w-full max-w-3xl px-4 py-6", reserveViewport && "min-h-[60dvh]", className)}>
        <FormSkeleton />
      </div>
    );
  }

  if (variant === "article") {
    return (
      <div className={cn("mx-auto w-full max-w-4xl px-4 py-8 sm:px-6", reserveViewport && "min-h-[65dvh]", className)}>
        <ArticleSkeleton />
      </div>
    );
  }

  if (variant === "list") {
    return (
      <div className={wrapperClass}>
        <ListSkeleton rows={5} withAction />
      </div>
    );
  }

  return <PublicPageSkeleton reserveViewport={reserveViewport} className={className} />;
}

function PublicPageSkeleton({ reserveViewport, className }: { reserveViewport: boolean; className?: string }) {
  // Don't mount the card grid on quick transitions. Keep the footer below
  // the fold while the route chunk is pending.
  const visible = useDelayedLoading(true, 160);
  if (!visible) {
    return <div aria-busy="true" className={cn(reserveViewport && "min-h-dvh", className)} />;
  }

  return (
    <div
      data-skeleton="ready"
      role="status"
      aria-busy="true"
      aria-label="Loading page"
      className={cn(
        "mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6",
        reserveViewport && "min-h-dvh",
        className,
      )}
    >
      <div aria-hidden="true" className="space-y-3 border-b border-[#DEDEDA] pb-6">
        <Skeleton className="h-4 w-28" radius="sm" />
        <Skeleton className="h-9 w-2/3 max-w-lg" />
        <Skeleton className="h-4 w-full max-w-2xl" />
      </div>
      <div aria-hidden="true" className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <CardSkeleton withImage lines={2} />
        <CardSkeleton withImage lines={2} />
        <CardSkeleton withImage lines={2} className="hidden lg:flex" />
      </div>
      <span className="sr-only">Loading page</span>
    </div>
  );
}

export function ButtonLoader({
  label,
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span className={cn("inline-flex items-center justify-center gap-2", className)}>
      <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden="true" />
      {label ? <span>{label}</span> : null}
    </span>
  );
}

/**
 * Unobtrusive hairline bar displayed at the top of the viewport during deferred navigation or fetches.
 */
export function RouteLoadingIndicator({
  active,
  delayMs = 150,
}: {
  active: boolean;
  delayMs?: number;
}) {
  const show = useDelayedLoading(active, delayMs);
  // Failsafe: never let the bar run forever if a request hangs after a
  // deployment (cold function, slow network). Hide after 6s of continuous
  // activity; the next fetch cycle can show it again.
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    if (!show) {
      setExpired(false);
      return;
    }
    const cap = window.setTimeout(() => setExpired(true), 6000);
    return () => window.clearTimeout(cap);
  }, [show]);
  if (!show || expired) return null;

  return (
    <div
      role="progressbar"
      aria-label="Loading content"
      aria-valuetext="Loading"
      className="pointer-events-none fixed inset-x-0 top-0 z-[80] h-0.5 overflow-hidden bg-[#86242A]/15"
    >
      <div className="rc-route-progress-bar h-full w-1/2 bg-[#86242A]" />
    </div>
  );
}

/**
 * Subtle non-blocking badge used when visible content is being refreshed in the background.
 */
export function UpdatingIndicator({
  active,
  label = "Updating...",
  className,
}: {
  active: boolean;
  label?: string;
  className?: string;
}) {
  const show = useDelayedLoading(active, 150);
  if (!show) return null;

  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border border-[#DEDEDA] bg-[#F5F4F0] px-2.5 py-1 text-[12px] font-medium text-[#555555] dark:border-white/15 dark:bg-white/10 dark:text-slate-200",
        className,
      )}
    >
      <RefreshCw className="h-3 w-3 animate-spin text-[#86242A] dark:text-[#C5A45D]" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function LoadingRegion({
  loading,
  fetching = false,
  fallback,
  children,
  className,
}: {
  loading: boolean;
  fetching?: boolean;
  fallback: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div aria-busy={loading || fetching ? "true" : undefined} className={className}>
      {loading ? fallback : children}
    </div>
  );
}
