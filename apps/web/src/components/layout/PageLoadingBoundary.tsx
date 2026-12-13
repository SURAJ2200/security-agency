import { Suspense, type ReactNode } from "react";

export function PageLoadingBoundary({
  children,
  reserveViewport = false,
}: {
  children: ReactNode;
  reserveViewport?: boolean;
}) {
  return (
    <Suspense fallback={
      <div role="status" aria-live="polite"
        className={`space-y-5 p-4 animate-pulse${reserveViewport ? " min-h-dvh" : ""}`}>
        <div className="h-7 w-48 rounded bg-slate-200 dark:bg-slate-800" />
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map(i => (
            <div key={i}
              className="h-24 rounded-xl bg-slate-100 dark:bg-slate-800" />
          ))}
        </div>
        <div className="h-64 rounded-xl bg-slate-100 dark:bg-slate-800" />
        <span className="sr-only">Loading page</span>
      </div>
    }>
      {children}
    </Suspense>
  );
}
