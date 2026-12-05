import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { Role } from "@sentricore/shared";
import { useAuth } from "@/lib/auth";
import { Skeleton } from "@/components/ui/skeleton";

export function ProtectedRoute({ roles }: { roles?: Role[] }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="space-y-3 p-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (!user) {
    const loginPath = location.pathname.startsWith("/app/admin") || location.pathname.startsWith("/app/supervisor")
      ? "/login/admin"
      : location.pathname.startsWith("/app/employee")
        ? "/login/employee"
        : "/login/client";
    return (
      <Navigate
        to={loginPath}
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  if (roles && !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
