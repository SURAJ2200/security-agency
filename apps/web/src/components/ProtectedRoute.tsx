import { OfflineAttendanceRecovery } from "./OfflineAttendanceRecovery";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import type { Role } from "@sentricore/shared";
import { useAuth } from "@/lib/auth";
import { PageSkeleton } from "@/components/ui/skeleton";

export function ProtectedRoute({
  roles,
  allowPortal,
}: {
  roles?: Role[];
  allowPortal?: "admin" | "client" | "employee" | "supervisor";
}) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return <PageSkeleton variant="dashboard" reserveViewport />;
  }

  if (!user && !navigator.onLine && location.pathname === "/app/employee/attendance") {
    return <OfflineAttendanceRecovery />;
  }

  if (!user) {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: `${location.pathname}${location.search}` }}
      />
    );
  }

  if (allowPortal) {
    const portalOk =
      user.portalAccess === allowPortal ||
      user.role === "super_admin" ||
      (roles ? roles.includes(user.role) : false);
    if (!portalOk) return <Navigate to="/" replace />;
  } else if (roles && !roles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return <Outlet />;
}
