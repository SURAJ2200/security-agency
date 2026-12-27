import { useQueryClient } from "@tanstack/react-query";
import {
  hasModulePermission,
  PORTAL_BY_ROLE,
  type AdminModule,
  type DashboardWidgetKey,
  type EmployeeModulePermissionMap,
  type ModulePermissionMap,
  type PermissionAction,
  type PortalAccessType,
  type Role,
} from "@sentricore/shared";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { api, ApiError, getToken, setToken } from "./api";

export type AuthUser = {
  id: string;
  email: string;
  full_name: string;
  phone?: string | null;
  role: Role;
  organization_id: string | null;
  branch_id: string | null;
  client_id: string | null;
  employee_id: string | null;
  locale: string;
  permissions?: ModulePermissionMap;
  scope?: string;
  roles?: string[];
  portalAccess?: PortalAccessType;
  employeeModules?: EmployeeModulePermissionMap;
  dashboardWidgets?: DashboardWidgetKey[];
};

type AuthContextValue = {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AuthUser>;
  setSession: (token: string, user: AuthUser) => AuthUser;
  logout: () => Promise<void>;
  portalPath: string;
  refresh: () => Promise<void>;
  can: (module: AdminModule, action?: PermissionAction) => boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);
  const lastRefreshAtRef = useRef(0);
  const refreshInFlightRef = useRef<{
    token: string;
    promise: Promise<void>;
  } | null>(null);

  const refresh = useCallback(async () => {
    const sessionToken = getToken();
    lastRefreshAtRef.current = Date.now();
    if (!sessionToken) {
      void queryClient.cancelQueries();
      queryClient.clear();
      setUser(null);
      setLoading(false);
      return;
    }
    const pending = refreshInFlightRef.current;
    if (pending?.token === sessionToken) {
      return pending.promise;
    }

    const request = (async () => {
      try {
        const data = await api<{ user: AuthUser | null }>("/auth/session");
        if (getToken() !== sessionToken) return;
        setUser(data.user);
        if (!data.user) {
          setToken(null);
          void queryClient.cancelQueries();
          queryClient.clear();
        }
      } catch (error) {
        if (getToken() !== sessionToken) return;
        if (error instanceof ApiError &&
            [401, 403].includes(error.status)) {
          setToken(null);
          setUser(null);
          void queryClient.cancelQueries();
          queryClient.clear();
        }
      } finally {
        if (getToken() === sessionToken || !getToken()) {
          setLoading(false);
        }
      }
    })();

    refreshInFlightRef.current = {
      token: sessionToken,
      promise: request,
    };

    try {
      await request;
    } finally {
      if (refreshInFlightRef.current?.promise === request) {
        refreshInFlightRef.current = null;
      }
    }
  }, [queryClient]);

  useEffect(() => {
    void refresh();
    const reconnect = () => void refresh();
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [refresh]);

  // Keep every tab on the same session: when another tab signs in or out,
  // re-validate here so headers and protected routes update immediately.
  // Token changes are detected via the storage event; a tab that signs out
  // after we loaded also gets caught by a visibility refresh.
  useEffect(() => {
    const refreshIfStale = () => {
      if (!getToken()) return;
      if (Date.now() - lastRefreshAtRef.current < 4_000) return;
      void refresh();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === "sentricore_token") void refresh();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") refreshIfStale();
    };
    const onFocus = () => refreshIfStale();
    const onForceRefresh = () => {
      if (Date.now() - lastRefreshAtRef.current < 1_000) return;
      void refresh();
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    window.addEventListener("sc:auth-refresh", onForceRefresh);
    document.addEventListener("visibilitychange", onVisibility);
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === "visible" && getToken()) {
        void refresh();
      }
    }, 120_000);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("sc:auth-refresh", onForceRefresh);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(intervalId);
    };
  }, [refresh]);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api<{ token: string; user: AuthUser }>("/auth/login", {
      method: "POST",
      json: { email, password },
    });
    await queryClient.cancelQueries();
    queryClient.clear();
    setToken(data.token);
    setUser(data.user);
    return data.user;
  }, [queryClient]);

  const setSession = useCallback((token: string, nextUser: AuthUser) => {
    void queryClient.cancelQueries();
    queryClient.clear();
    setToken(token);
    setUser(nextUser);
    return nextUser;
  }, [queryClient]);

  const logout = useCallback(async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } finally {
      setToken(null);
      setUser(null);
      await queryClient.cancelQueries();
      queryClient.clear();
    }
  }, [queryClient]);

  const portalPath = useMemo(() => {
    if (!user) return "/login/client";
    const portal = user.portalAccess || PORTAL_BY_ROLE[user.role] || "employee";
    if (portal === "admin") return "/app/admin";
    if (portal === "client") return "/app/client";
    if (portal === "supervisor") return "/app/supervisor";
    if (portal === "employee") return "/app/employee";
    return "/careers";
  }, [user]);

  const can = useCallback(
    (module: AdminModule, action: PermissionAction = "view") => {
      if (!user) return false;
      if (user.role === "super_admin") return true;
      return hasModulePermission(user.permissions, module, action);
    },
    [user],
  );

  const value = useMemo(
    () => ({ user, loading, login, setSession, logout, portalPath, refresh, can }),
    [user, loading, login, setSession, logout, portalPath, refresh, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
