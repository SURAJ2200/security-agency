import {
  ADMIN_NAV_GROUPS,
  PORTAL_BY_ROLE,
  hasModulePermission,
  resolvePostLoginDestination,
} from "@sentricore/shared";
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, Mail } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { getToken } from "@/lib/api";
import { useAuth, type AuthUser } from "@/lib/auth";
import { AuthShell } from "./AuthShell";

export function resolvePortalDestination(user: AuthUser): string {
  const portal = user.portalAccess || PORTAL_BY_ROLE[user.role] || "employee";
  if (portal === "admin") {
    if (user.role === "super_admin" || hasModulePermission(user.permissions, "command_center", "view")) {
      return "/app/admin/dashboard";
    }
    for (const grp of ADMIN_NAV_GROUPS) {
      const allowed = grp.pages.find((p) => hasModulePermission(user.permissions, p.module, p.action || "view"));
      if (allowed) return allowed.to;
    }
    return "/app/admin";
  }
  if (portal === "client") return "/app/client";
  if (portal === "supervisor") return "/app/supervisor/dashboard";
  return "/app/employee";
}

export function LoginPage() {
  const { login, user, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from;
  // Dedicated admin entry points keep their dashboard behaviour; the public
  // website login returns to the homepage instead of forcing the portal.
  const dedicatedAdminLogin = location.pathname.startsWith("/login/admin");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const { toast } = useToast();

  if (loading && getToken()) {
    return (
      <AuthShell
        badge="Account Sign In"
        headline="Restoring your session"
        subtitle="Checking your active RajCommando portal credentials..."
      >
        <Card className="p-8 shadow-sm">
          <div className="space-y-4">
            <div className="h-6 w-40 animate-pulse rounded bg-slate-100" />
            <div className="h-11 w-full animate-pulse rounded bg-slate-100" />
            <div className="h-11 w-full animate-pulse rounded bg-slate-100" />
          </div>
        </Card>
      </AuthShell>
    );
  }

  if (!loading && user) {
    return (
      <Navigate
        to={resolvePostLoginDestination(user, redirectTo, resolvePortalDestination(user))}
        replace
      />
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes("@")) {
      setError("Please enter a valid work email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }

    setSubmitting(true);
    try {
      const user = await login(trimmedEmail, password);
      toast({
        title: "Welcome to Rajcommando Agency!",
        description: `Signed in as ${user.full_name}`,
        type: "success",
        duration: 6000,
      });

      // Public website login returns to the homepage and waits for the user
      // to choose Dashboard. A validated protected-route return URL is still
      // honoured, and the dedicated admin login keeps going straight to the
      // admin dashboard. resolvePostLoginDestination rejects open redirects
      // and cross-portal returns.
      const fallback = dedicatedAdminLogin
        ? resolvePortalDestination(user)
        : "/";
      navigate(resolvePostLoginDestination(user, redirectTo, fallback), {
        replace: true,
      });
    } catch (err) {
      const status = (err as { status?: number })?.status;
      const msg =
        status && status >= 500
          ? "Unable to reach the authentication server. Please verify the API and database connection."
          : err instanceof Error && err.message && err.message !== "Request failed"
            ? err.message
            : "Invalid email or password.";
      setError(msg);
      toast({ title: msg, type: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      badge="Account Sign In"
      headline="Enterprise Security Command & Workforce Operations"
      subtitle="Sign in with your RajCommando account to continue to the public website and your assigned workspace."
    >
      <Card className="border-navy/10 bg-white p-6 shadow-xl sm:p-8">
        <div>
          <img
            src="/branding/rajcommando-logo-horizontal.svg"
            alt="RajCommando Security Services"
            width={180}
            height={42}
            className="mb-4 h-9 w-auto"
          />
          <h1 className="font-display text-2xl font-bold text-navy">Sign in to RajCommando</h1>
          <p className="mt-1 text-sm text-slategray">
            {dedicatedAdminLogin
              ? "Enter your administrator credentials to open the admin dashboard."
              : "Enter your email and password. You’ll return to the RajCommando homepage — open your portal from the header whenever you’re ready."}
          </p>
        </div>

        {redirectTo === "/request-deployment" && (
          <div className="mt-4 rounded-lg border border-royal/20 bg-royal/5 px-3.5 py-2.5 text-xs font-medium text-royal">
            Sign in to submit a security deployment request.
          </div>
        )}

        <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="relative">
            <Mail className="pointer-events-none absolute left-3 top-[28px] z-10 h-4 w-4 -translate-y-1/2 text-slategray" />
            <Input
              id="login-email"
              label="Email Address"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="pl-9"
              required
            />
          </div>

          <div className="space-y-1">
            <div className="flex justify-end">
              <div className="flex items-center gap-3">
                <Link to="/verify-email" className="text-xs font-medium text-slategray hover:text-navy hover:underline">
                  Verify email?
                </Link>
                <Link to="/reset-password" className="text-xs font-medium text-royal hover:underline">
                  Reset password?
                </Link>
              </div>
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-[28px] z-10 h-4 w-4 -translate-y-1/2 text-slategray" />
              <Input
                id="login-password"
                label="Password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="pl-9 pr-10"
                required
              />
              <button
                type="button"
                aria-label={showPassword ? "Hide password" : "Show password"}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-[28px] z-10 -translate-y-1/2 rounded p-1 text-slategray hover:text-navy"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <Button
            className="w-full"
            type="submit"
            isLoading={submitting}
            loadingText="Signing in..."
          >
            Sign In <ArrowRight className="h-4 w-4" />
          </Button>
        </form>

        <div className="mt-5 border-t border-navy/10 pt-5 text-center text-sm text-slategray">
          Don&apos;t have an account?{" "}
          <Link to="/signup" className="font-semibold text-royal hover:underline">
            Sign up
          </Link>
        </div>
      </Card>
    </AuthShell>
  );
}
