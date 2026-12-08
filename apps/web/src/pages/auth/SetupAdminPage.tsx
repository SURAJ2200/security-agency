import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowRight, Building2, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, Shield } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth, type AuthUser } from "@/lib/auth";
import { AuthShell } from "./AuthShell";

type SetupStatus = {
  setupRequired: boolean;
  bootstrapConfigured: boolean;
};

export function SetupAdminPage() {
  const { setSession } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const { data: status, isLoading, error: statusError } = useQuery({
    queryKey: ["auth", "setup-status"],
    queryFn: () => api<SetupStatus>("/auth/setup-status"),
    retry: false,
  });

  const [bootstrapSecret, setBootstrapSecret] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [branchName, setBranchName] = useState("Headquarters");
  const [branchCity, setBranchCity] = useState("");
  const [branchState, setBranchState] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showSecret, setShowSecret] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    if (!bootstrapSecret.trim()) {
      setError("Bootstrap secret is required.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await api<{ token: string; user: AuthUser }>("/auth/setup-admin", {
        method: "POST",
        json: {
          bootstrapSecret,
          organizationName: organizationName.trim(),
          legalName: legalName.trim() || undefined,
          branchName: branchName.trim(),
          branchCity: branchCity.trim(),
          branchState: branchState.trim(),
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
          confirmPassword,
        },
      });
      setSession(res.token, res.user);
      toast({ title: "Organization and Super Admin initialized", type: "success" });
      navigate("/app/admin/dashboard", { replace: true });
    } catch (err) {
      const msg =
        err instanceof Error && err.message && err.message !== "Request failed"
          ? err.message
          : "Setup failed.";
      setError(msg);
      toast({ title: msg, type: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      badge="One-Time Initial Setup"
      headline="Initialize SentriCore Production Workspace"
      subtitle="Configure your agency legal entity, primary headquarters branch, baseline HR settings, and first Super Admin account."
    >
      <Card className="border-navy/10 bg-white p-6 shadow-xl sm:p-8">
        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-sm text-slategray">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-royal" />
            Checking initialization status...
          </div>
        ) : statusError ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{(statusError as Error).message || "Unable to verify setup status."}</span>
            </div>
            <Button asChild variant="outline" className="w-full">
              <Link to="/login">Go to Sign In</Link>
            </Button>
          </div>
        ) : !status?.setupRequired ? (
          <div className="space-y-5 py-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-navy">Initial Setup Already Completed</h1>
              <p className="mt-1.5 text-sm text-slategray">
                A Super Admin account already exists. One-time bootstrap setup is permanently disabled.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button asChild className="flex-1">
                <Link to="/login/admin">Admin Sign In</Link>
              </Button>
              <Button asChild variant="outline" className="flex-1">
                <Link to="/">Back to Website</Link>
              </Button>
            </div>
          </div>
        ) : !status.bootstrapConfigured ? (
          <div className="space-y-4 py-2">
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
              <div>
                <p className="font-semibold">Server Secret Required</p>
                <p className="mt-1 text-xs">
                  Set <code>BOOTSTRAP_SECRET</code> (minimum 8 characters) in your server or Vercel environment variables, redeploy or restart, then reload this page.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy text-gold">
                <Shield className="h-5 w-5" />
              </span>
              <div>
                <h1 className="font-display text-xl font-bold text-navy">First-Time Super Admin Setup</h1>
                <p className="text-xs text-slategray">
                  Automatically locks and disables after creating the initial Super Admin.
                </p>
              </div>
            </div>

            <form className="mt-5 space-y-4" onSubmit={handleSubmit}>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold uppercase tracking-wide text-navy">
                  Bootstrap Secret (`BOOTSTRAP_SECRET`)
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slategray" />
                  <Input
                    type={showSecret ? "text" : "password"}
                    value={bootstrapSecret}
                    onChange={(e) => setBootstrapSecret(e.target.value)}
                    placeholder="Enter server BOOTSTRAP_SECRET"
                    className="pl-9 pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowSecret((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slategray hover:text-navy"
                    aria-label={showSecret ? "Hide secret" : "Show secret"}
                  >
                    {showSecret ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="grid gap-3 rounded-xl border border-navy/10 bg-cloud/60 p-4 sm:grid-cols-2">
                <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-navy sm:col-span-2">
                  <Building2 className="h-3.5 w-3.5 text-royal" /> Organization & Headquarters Branch
                </p>
                <Input
                  placeholder="Organization Name *"
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  required
                />
                <Input
                  placeholder="Registered Legal Name (optional)"
                  value={legalName}
                  onChange={(e) => setLegalName(e.target.value)}
                />
                <Input
                  placeholder="HQ Branch Name *"
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  required
                />
                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="City *"
                    value={branchCity}
                    onChange={(e) => setBranchCity(e.target.value)}
                    required
                  />
                  <Input
                    placeholder="State *"
                    value={branchState}
                    onChange={(e) => setBranchState(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  placeholder="Super Admin Full Name *"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
                <Input
                  type="tel"
                  placeholder="Phone Number *"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                />
                <Input
                  type="email"
                  placeholder="Admin Email Address *"
                  className="sm:col-span-2"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
                <div className="relative">
                  <Input
                    type={showPassword ? "text" : "password"}
                    placeholder="Password (min 8 chars) *"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slategray hover:text-navy"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <Input
                  type={showPassword ? "text" : "password"}
                  placeholder="Confirm Password *"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                />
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
                    <Loader2 className="h-4 w-4 animate-spin" /> Initializing workspace...
                  </>
                ) : (
                  <>
                    Initialize Super Admin <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>
          </>
        )}
      </Card>
    </AuthShell>
  );
}
