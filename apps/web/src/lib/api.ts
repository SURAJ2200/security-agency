const TOKEN_KEY = "sentricore_token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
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

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
    body: options.json !== undefined ? JSON.stringify(options.json) : options.body,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith("/auth/login") && !path.startsWith("/auth/session")) {
      setToken(null);
      if (typeof window !== "undefined" && window.location.pathname.startsWith("/app/")) {
        const loginTarget = window.location.pathname.startsWith("/app/admin")
          ? "/login/admin"
          : window.location.pathname.startsWith("/app/employee")
            ? "/login/employee"
            : "/login/client";
        window.location.assign(loginTarget);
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
