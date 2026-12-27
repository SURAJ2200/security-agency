import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  api,
  getFriendlyErrorMessage,
  isOfflineError,
  isTimeoutError,
} from "../../../../web/src/lib/api.js";

describe("Global skeleton loading system & API lifecycle regression", () => {
  const webRoot = resolve(import.meta.dirname, "../../../../web/src");

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("handles offline state immediately without leaving requests hanging", async () => {
    vi.stubGlobal("navigator", { onLine: false });
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    vi.stubGlobal("sessionStorage", { removeItem: () => {} });

    await expect(api("/public/jobs")).rejects.toMatchObject({
      name: "Error",
      status: 0,
      code: "OFFLINE",
    });

    const err = new ApiError("You are currently offline.", 0, { offline: true }, "OFFLINE");
    expect(isOfflineError(err)).toBe(true);
    expect(getFriendlyErrorMessage(err)).toContain("offline");
  });

  it("aborts slow stalled requests at timeoutMs and classifies timeout errors", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", { onLine: true });
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    vi.stubGlobal("sessionStorage", { removeItem: () => {} });
    vi.stubGlobal(
      "fetch",
      vi.fn((_url: string, init?: RequestInit) => {
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("The operation was aborted", "AbortError"));
          });
        });
      }),
    );

    const promise = api("/public/posts", { timeoutMs: 250 });
    const assertion = expect(promise).rejects.toSatisfy((err: unknown) => {
      return isTimeoutError(err) && (err as ApiError).status === 408;
    });

    await vi.advanceTimersByTimeAsync(300);
    await assertion;
    expect(getFriendlyErrorMessage(new ApiError("Timeout", 408, undefined, "TIMEOUT"))).toContain(
      "took too long",
    );
  });

  it("exports all required reusable accessible skeleton components and reduced-motion styles", () => {
    const skeletonSource = readFileSync(resolve(webRoot, "components/ui/skeleton.tsx"), "utf-8");
    const requiredExports = [
      "export function Skeleton",
      "export function TextSkeleton",
      "export function ImageSkeleton",
      "export function CardSkeleton",
      "export function ListSkeleton",
      "export function TableSkeleton",
      "export function ChartSkeleton",
      "export function DashboardSkeleton",
      "export function FormSkeleton",
      "export function ArticleSkeleton",
      "export function PageSkeleton",
      "export function ButtonLoader",
      "export function RouteLoadingIndicator",
      "export function UpdatingIndicator",
      "export function useDelayedLoading",
    ];
    for (const sym of requiredExports) {
      expect(skeletonSource).toContain(sym);
    }

    expect(skeletonSource).toContain('aria-hidden={decorative ? "true"');
    expect(skeletonSource).toContain('aria-busy="true"');
    expect(skeletonSource).toContain('role="status"');

    const cssSource = readFileSync(resolve(webRoot, "index.css"), "utf-8");
    expect(cssSource).toContain(".rc-skeleton-shimmer");
    expect(cssSource).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("preserves instant static catalog rendering on public SEO pages and prevents double submits", () => {
    const staticPages = ["StaticPages.tsx", "CareersPage.tsx"]
      .map(file => readFileSync(resolve(webRoot, "pages/public", file), "utf-8"))
      .join("\n");
    expect(staticPages).not.toContain(">Loading services...<");
    expect(staticPages).not.toContain(">Loading open positions...</p>");
    expect(staticPages).not.toContain(">Loading service details...<");
    expect(staticPages).toContain("applyingJobId === String(job.id)");

    const buttonSource = readFileSync(resolve(webRoot, "components/ui/button.tsx"), "utf-8");
    const publicUiSource = readFileSync(resolve(webRoot, "components/public/PublicUI.tsx"), "utf-8");
    expect(buttonSource).toContain("ButtonLoader");
    expect(buttonSource).toContain("aria-busy");
    expect(publicUiSource).toContain("ButtonLoader");
    expect(publicUiSource).toContain("aria-busy");
  });
});
