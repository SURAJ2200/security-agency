const TOKEN_KEY = "sentricore_token";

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
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function api<T = unknown>(
  path: string,
  options: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.json !== undefined) headers.set("Content-Type", "application/json");
  const token = getToken();
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const started = performance.now();
  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
    body: options.json !== undefined ? JSON.stringify(options.json) : options.body,
  });

  const data = await res.json().catch(() => ({}));

  if (import.meta.env.DEV) {
    const duration = Math.round(performance.now() - started);
    const method = options.method || "GET";
    console.info(
      `[SentriCore API] ${method} ${path.split("?")[0]} | ${res.status} | ${duration}ms`
    );
  }

  if (!res.ok) {
    if (res.status === 429) {
      const raw = Number(
        res.headers.get("Retry-After") ||
        data.retryAfter || 60
      );

      const seconds = Number.isFinite(raw)
        ? Math.max(1, Math.ceil(raw))
        : 60;

      throw new ApiError(
        `Too many requests. Please retry after ${seconds} seconds.`,
        429,
        { ...data, retryAfter: seconds }
      );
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
      typeof data.error === "string" ? data.error : data.message || "Request failed",
      res.status,
      data,
    );
  }
  return data as T;
}
