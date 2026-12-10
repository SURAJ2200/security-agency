import { PORTAL_BY_ROLE } from "@sentricore/shared";
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Lock, Mail } from "lucide-react";
import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useAuth, type AuthUser } from "@/lib/auth";
import { AuthShell } from "./AuthShell";

export function resolvePortalDestination(user: AuthUser): string {
  const portal = user.portalAccess || PORTAL_BY_ROLE[user.role] || "employee";
  if (portal === "admin") return "/app/admin/dashboard";
  if (portal === "client") return "/app/client";
  if (portal === "supervisor") return "/app/supervisor/dashboard";
  return "/app/employee";
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectTo = (location.state as { from?: string } | null)?.from;

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const { toast } = useToast();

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
      toast({ title: "Signed in successfully", type: "success" });

      const destination = resolvePortalDestination(user);
      const portalPrefix = destination.startsWith("/app/admin")
        ? "/app/admin"
        : destination.startsWith("/app/client")
          ? "/app/client"
          : destination.startsWith("/app/supervisor")
            ? "/app/supervisor"
            : "/app/employee";

      if (
        redirectTo &&
        ((redirectTo === "/request-deployment" && portalPrefix === "/app/client") ||
          redirectTo.startsWith(portalPrefix))
      ) {
        navigate(redirectTo, { replace: true });
        return;
      }
      navigate(destination, { replace: true });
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
      subtitle="Sign in with your RajForce account to open your assigned workspace automatically."
    >
      <Card className="border-navy/10 bg-white p-6 shadow-xl sm:p-8">
        <div>
          <img
            src="/branding/rajforce-logo-horizontal.svg"
            alt="RajForce Security Services"
            width={180}
            height={42}
            className="mb-4 h-9 w-auto"
          />
          <h1 className="font-display text-2xl font-bold text-navy">Sign in to RajForce</h1>
          <p className="mt-1 text-sm text-slategray">
            Enter your email and password to continue to your portal.
          </p>
        </div>

        {redirectTo === "/request-deployment" && (
          <div className="mt-4 rounded-lg border border-royal/20 bg-royal/5 px-3.5 py-2.5 text-xs font-medium text-royal">
            Sign in to submit a security deployment request.
          </div>
        )}

        <form className="mt-6 space-y-4" onSubmit={handleSubmit} noValidate>
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="block text-xs font-semibold uppercase tracking-wide text-navy">
              Email Address
            </label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slategray" />
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="pl-9"
                required
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="login-password" className="block text-xs font-semibold uppercase tracking-wide text-navy">
                Password
              </label>
              <Link to="/reset-password" className="text-xs font-medium text-royal hover:underline">
                Reset password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slategray" />
              <Input
                id="login-password"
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
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slategray hover:text-navy"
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

          <Button className="w-full" type="submit" disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Signing in...
              </>
            ) : (
              <>
                Sign In <ArrowRight className="h-4 w-4" />
              </>
            )}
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
