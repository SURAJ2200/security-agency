import { AlertTriangle, ChevronLeft, ChevronRight, Inbox, Search, WifiOff } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ListSkeleton, UpdatingIndicator } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type PortalBreadcrumb = {
  label: string;
  to?: string;
};

export function PortalPageHeader({
  title,
  subtitle,
  breadcrumbs,
  badge,
  actions,
  className,
}: {
  title: string;
  subtitle?: string;
  breadcrumbs?: PortalBreadcrumb[];
  badge?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-6 flex flex-col gap-3 border-b border-[#E2E5E9] pb-4 sm:flex-row sm:items-center sm:justify-between", className)}>
      <div className="min-w-0">
        {breadcrumbs && breadcrumbs.length > 0 && (
          <nav aria-label="Breadcrumb" className="mb-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[#595959]">
            {breadcrumbs.map((crumb, idx) => (
              <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
                {idx > 0 && <span aria-hidden="true">/</span>}
                {crumb.to ? (
                  <Link to={crumb.to} className="hover:text-[#86242A]">
                    {crumb.label}
                  </Link>
                ) : (
                  <span className="font-medium text-[#171717]">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>
        )}
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="text-[24px] font-semibold leading-tight text-[#171717] sm:text-[26px]">
            {title}
          </h1>
          {badge}
        </div>
        {subtitle && <p className="mt-1 text-sm leading-[1.55] text-[#404040]">{subtitle}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function PortalMetricCard({
  label,
  value,
  hint,
  icon: Icon,
  to,
  accent = "default",
}: {
  label: string;
  value: string | number;
  hint?: string;
  icon?: ComponentType<{ className?: string }>;
  to?: string;
  accent?: "default" | "primary" | "success" | "warning" | "danger";
}) {
  const iconColors = {
    default: "bg-[#F5F4F0] text-[#222222]",
    primary: "bg-[#86242A]/10 text-[#86242A]",
    success: "bg-[#287A45]/12 text-[#287A45]",
    warning: "bg-[#C5A45D]/20 text-[#7A6021]",
    danger: "bg-[#B42318]/12 text-[#B42318]",
  } as const;

  const content = (
    <Card className="flex h-full items-start justify-between gap-3 p-4 sm:p-5">
      <div className="min-w-0">
        <p className="text-xs font-medium uppercase tracking-wide text-[#6B7280]">{label}</p>
        <p className="mt-1.5 text-2xl font-semibold tracking-tight text-[#222222]">{value}</p>
        {hint && <p className="mt-1 text-xs text-[#6B7280]">{hint}</p>}
      </div>
      {Icon && (
        <span className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-md", iconColors[accent])}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
      )}
    </Card>
  );

  return to ? (
    <Link to={to} className="block h-full">
      {content}
    </Link>
  ) : (
    content
  );
}

export function PortalSection({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={cn("p-4 sm:p-6", className)}>
      <div className="mb-4 flex flex-col gap-2 border-b border-[#E2E5E9] pb-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[17px] font-semibold text-[#222222]">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-[#6B7280]">{description}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </Card>
  );
}

export function PortalStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  const normalized = status.toLowerCase();
  let style = "bg-[#F5F4F0] text-[#555555] border-[#E2E5E9]";
  if (/(active|approved|completed|present|checked_in|verified|paid|published|resolved)/.test(normalized)) {
    style = "bg-[#287A45]/10 text-[#287A45] border-[#287A45]/25";
  } else if (/(pending|review|survey|draft|in_progress|scheduled|assigned)/.test(normalized)) {
    style = "bg-[#C5A45D]/15 text-[#755A1D] border-[#C5A45D]/35";
  } else if (/(rejected|cancelled|absent|missed|critical|overdue|failed|suspended)/.test(normalized)) {
    style = "bg-[#B42318]/10 text-[#B42318] border-[#B42318]/25";
  }
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold capitalize",
        style,
        className,
      )}
    >
      {status.replaceAll("_", " ")}
    </span>
  );
}

export function PortalFilterBar({
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search records...",
  children,
}: {
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  children?: ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-col gap-3 rounded-lg border border-[#E2E5E9] bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
      {onSearchChange && (
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#6B7280]" />
          <Input
            type="search"
            value={searchValue ?? ""}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="pl-9"
          />
        </div>
      )}
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function PortalEmptyState({
  icon: Icon = Inbox,
  title,
  description,
  action,
}: {
  icon?: ComponentType<{ className?: string }>;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[#E2E5E9] bg-[#F5F4F0]/50 px-6 py-10 text-center">
      <span className="flex h-11 w-11 items-center justify-center rounded-md border border-[#E2E5E9] bg-white text-[#6B7280]">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <p className="mt-3 text-sm font-semibold text-[#222222]">{title}</p>
      {description && <p className="mt-1 max-w-md text-xs text-[#6B7280]">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PortalErrorState({
  message = "Unable to load records.",
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  const isOffline = typeof navigator !== "undefined" && !navigator.onLine;
  const Icon = isOffline ? WifiOff : AlertTriangle;
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-lg border border-[#B42318]/25 bg-[#B42318]/5 px-6 py-8 text-center"
    >
      <Icon className="h-6 w-6 text-[#B42318]" aria-hidden="true" />
      <p className="mt-2 text-sm font-semibold text-[#222222]">
        {isOffline ? "You are offline" : "Something went wrong"}
      </p>
      <p className="mt-1 text-xs text-[#555555]">
        {isOffline
          ? "Offline or uncached data cannot be fetched right now. Reconnect and try again."
          : message}
      </p>
      {onRetry && (
        <Button variant="outline" size="sm" className="mt-4" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function PortalLoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return <ListSkeleton rows={rows} />;
}

export function PortalUpdatingBanner({ active, label }: { active: boolean; label?: string }) {
  return <UpdatingIndicator active={active} label={label} />;
}

export function PortalPagination({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange: (next: number) => void;
}) {
  if (totalPages <= 1) return null;
  return (
    <div className="mt-4 flex items-center justify-between border-t border-[#E2E5E9] pt-3 text-xs text-[#6B7280]">
      <span>
        Page {page} of {totalPages}
      </span>
      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="sm"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeft className="h-4 w-4" />
          Prev
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}
