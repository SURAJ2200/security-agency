const TOKEN_KEY = "sentricore_token";
const DEFAULT_REQUEST_TIMEOUT_MS = 20_000;

export type ApiErrorCode = "OFFLINE" | "TIMEOUT" | "NETWORK" | "RATE_LIMIT" | "HTTP";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (getToken() !== token) sessionStorage.removeItem("sc_offline_duty_v1");
  if (!token) localStorage.removeItem(TOKEN_KEY);
  else localStorage.setItem(TOKEN_KEY, token);
}

export class ApiError extends Error {
  status: number;
  details: unknown;
  code: ApiErrorCode;

  constructor(message: string, status: number, details?: unknown, code: ApiErrorCode = "HTTP") {
    super(message);
    this.status = status;
    this.details = details;
    this.code = code;
  }
}

export function isOfflineError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  return err instanceof ApiError && err.code === "OFFLINE";
}

export function isTimeoutError(err: unknown): boolean {
  return err instanceof ApiError && err.code === "TIMEOUT";
}

export function getFriendlyErrorMessage(
  err: unknown,
  fallback = "Unable to complete request. Please try again.",
): string {
  if (isOfflineError(err)) {
    return "You appear to be offline. Reconnect to the internet and try again.";
  }
  if (isTimeoutError(err)) {
    return "The server took too long to respond. Please retry in a moment.";
  }
  if (err instanceof ApiError && err.message && err.message !== "Request failed") {
    return err.message;
  }
  if (err instanceof Error && err.message && err.message !== "Failed to fetch") {
    return err.message;
  }
  return fallback;
}

function extractApiErrorMessage(data: Record<string, unknown>): string {
  if (typeof data.error === "string" && data.error.trim()) return data.error;
  if (data.error && typeof data.error === "object") {
    const flattened = data.error as {
      formErrors?: unknown;
      fieldErrors?: Record<string, unknown>;
    };
    const parts: string[] = [];
    if (Array.isArray(flattened.formErrors)) {
      for (const msg of flattened.formErrors) {
        if (typeof msg === "string" && msg.trim()) parts.push(msg);
      }
    }
    if (flattened.fieldErrors && typeof flattened.fieldErrors === "object") {
      for (const [field, errs] of Object.entries(flattened.fieldErrors)) {
        if (Array.isArray(errs) && typeof errs[0] === "string" && errs[0].trim()) {
          parts.push(`${field}: ${errs[0]}`);
        }
      }
    }
    if (parts.length > 0) return parts.join("; ");
  }
  if (typeof data.message === "string" && data.message.trim()) return data.message;
  return "Request failed";
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit & { json?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const { json, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS, signal: externalSignal, ...fetchOptions } = options;

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new ApiError("You are currently offline.", 0, { offline: true }, "OFFLINE");
  }

  const headers = new Headers(fetchOptions.headers || {});
  if (json !== undefined) headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  const timeoutId =
    timeoutMs > 0
      ? globalThis.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : undefined;

  const started = performance.now();
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      ...fetchOptions,
      signal: controller.signal,
      headers,
      body: json !== undefined ? JSON.stringify(json) : fetchOptions.body,
    });
  } catch (err) {
    if (timedOut) {
      throw new ApiError("Request timed out. Please try again.", 408, { timeoutMs }, "TIMEOUT");
    }
    if (externalSignal?.aborted) {
      throw err;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      throw new ApiError("You are currently offline.", 0, { offline: true }, "OFFLINE");
    }
    throw new ApiError("Network error. Please check your connection and try again.", 0, undefined, "NETWORK");
  } finally {
    if (timeoutId !== undefined) globalThis.clearTimeout(timeoutId);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }

  const data = await res.json().catch(() => ({}));

  if (import.meta.env.DEV) {
    const duration = Math.round(performance.now() - started);
    const method = fetchOptions.method || "GET";
    console.info(
      `[SentriCore API] ${method} ${path.split("?")[0]} | ${res.status} | ${duration}ms`,
    );
  }

  if (!res.ok) {
    if (res.status === 429) {
      const raw = Number(res.headers.get("Retry-After") || data.retryAfter || 60);
      const seconds = Number.isFinite(raw) ? Math.max(1, Math.ceil(raw)) : 60;
      throw new ApiError(
        `Too many requests. Please retry after ${seconds} seconds.`,
        429,
        { ...data, retryAfter: seconds },
        "RATE_LIMIT",
      );
    }
    if (res.status === 403 && !path.startsWith("/auth/") && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("sc:auth-refresh"));
    }
    if (res.status === 401 && !path.startsWith("/auth/login") && !path.startsWith("/auth/session")) {
      if (getToken() !== token) {
        throw new ApiError("Session changed", 401);
      }
      setToken(null);
      if (typeof window !== "undefined" && window.location.pathname.startsWith("/app/")) {
        window.location.assign("/login");
      }
    }
    throw new ApiError(
      extractApiErrorMessage(data as Record<string, unknown>),
      res.status,
      data,
      "HTTP",
    );
  }
  return data as T;
}
