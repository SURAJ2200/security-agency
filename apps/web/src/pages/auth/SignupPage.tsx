import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  Phone,
  User,
} from "lucide-react";
import { signupSchema } from "@sentricore/shared";
import { useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, getToken } from "@/lib/api";
import { useAuth, type AuthUser } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { AuthShell } from "./AuthShell";
import { resolvePortalDestination } from "./LoginPage";

type AccountType = "employee" | "supervisor" | "client";

const fieldIds = {
  accountType: "signup-account-type",
  fullName: "signup-name",
  email: "signup-email",
  phone: "signup-phone",
  password: "signup-password",
  confirmPassword: "signup-confirm",
};

function showFieldError(form: HTMLFormElement, errors: Record<string, string[] | undefined>) {
  for (const [key, id] of Object.entries(fieldIds)) {
    const message = errors[key]?.[0];
    const field = form.elements.namedItem(id);
    if (message && (field instanceof HTMLInputElement || field instanceof HTMLSelectElement)) {
      field.setCustomValidity(key === "accountType" ? "Select an account type." : message);
      field.reportValidity();
      return true;
    }
  }
  return false;
}

const ACCOUNT_OPTIONS: Array<{
  type: AccountType;
  title: string;
  subtitle: string;
}> = [
  {
    type: "employee",
    title: "Employee",
    subtitle: "Shifts, GPS/QR attendance, leave & payslips",
  },
  {
    type: "supervisor",
    title: "Supervisor",
    subtitle: "Site monitoring, verification & daily reports",
  },
  {
    type: "client",
    title: "Client",
    subtitle: "Site coverage, attendance, incidents & billing",
  },
];

type SignupResponse = {
  requiresVerification: boolean;
  message?: string;
  token?: string;
  user: AuthUser;
};

export function SignupPage() {
  const { setSession, user, loading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [accountType, setAccountType] = useState<AccountType | "">("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState("");

  if (loading && getToken()) {
    return (
      <AuthShell
        badge="Create Account"
        headline="Checking active session"
        subtitle="Verifying your RajCommando account status..."
      >
        <Card className="p-8 shadow-sm">
          <div className="space-y-4">
            <div className="h-6 w-40 animate-pulse rounded bg-slate-100" />
            <div className="h-11 w-full animate-pulse rounded bg-slate-100" />
          </div>
        </Card>
      </AuthShell>
    );
  }

  if (!loading && user) {
    return <Navigate to={resolvePortalDestination(user)} replace />;
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setVerificationNotice("");

    const result = signupSchema.safeParse({ accountType, fullName, email, phone, password, confirmPassword });
    if (!result.success) {
      showFieldError(form, result.error.flatten().fieldErrors);
      return;
    }

    setSubmitting(true);
    try {
      const res = await api<SignupResponse>("/auth/signup", {
        method: "POST",
        json: result.data,
      });

      if (res.token && !res.requiresVerification) {
        // Public registration follows the same rule as public login: establish
        // the session, then land on the public homepage with the authenticated
        // header. Verification-required accounts keep the existing notice flow.
        setSession(res.token, res.user);
        toast({
          title: "Welcome to Rajcommando Agency!",
          description: "Your account has been created successfully.",
          type: "success",
          duration: 6000,
        });
        navigate("/", { replace: true });
        return;
      }

      setVerificationNotice(
        res.message || "Account registered. Please verify your email address before signing in.",
      );
      toast({ title: "Registration complete", type: "success" });
    } catch (err) {
      if (err instanceof ApiError) {
        const details = err.details as { error?: { fieldErrors?: Record<string, string[]> } } | undefined;
        if (err.status === 409 && showFieldError(form, { email: [err.message] })) return;
        const errors = details?.error?.fieldErrors;
        if (errors && showFieldError(form, errors)) return;
      }
      const msg =
        err instanceof Error && err.message && err.message !== "Request failed"
          ? err.message
          : "Registration failed. Please try again later.";
      toast({ title: msg, type: "error" });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      badge="Create RajCommando Account"
      headline="Join Your Security Operations Workspace"
      subtitle="Register as an Employee, Field Supervisor, or Client organization user backed by live PostgreSQL RBAC."
    >
      <Card className="border-navy/10 bg-white p-6 shadow-xl sm:p-8">
        <div>
          <h1 className="font-display text-2xl font-bold text-navy">Create your account</h1>
          <p className="mt-1 text-sm text-slategray">
            Select your account type below and complete your registration details.
          </p>
        </div>

        {verificationNotice ? (
          <div className="mt-6 space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
              <div className="space-y-1">
                <p className="font-semibold">Registration Recorded</p>
                <p className="text-sm">{verificationNotice}</p>
              </div>
            </div>
            <Button asChild className="w-full">
              <Link to="/login">Go to Sign In</Link>
            </Button>
          </div>
        ) : (
          <form className="mt-5 space-y-4" onSubmit={handleSubmit} noValidate
            onChange={(event) => {
              const field = event.target;
              if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) {
                field.setCustomValidity("");
              }
            }}
          >
            <div className="space-y-1.5">
              <label htmlFor="signup-account-type" className="block text-xs font-semibold uppercase tracking-wide text-navy">
                Account Type <span className="text-red-500" aria-hidden="true">*</span>
              </label>
              <select
                id="signup-account-type"
                required
                aria-required="true"
                value={accountType}
                onChange={(e) => setAccountType(e.target.value as AccountType | "")}
                className={cn(
                  "flex h-11 w-full rounded-md border border-navy/15 bg-white px-3 text-sm outline-none ring-royal/40 focus:ring-2",
                  !accountType ? "text-slategray" : "font-medium text-navy",
                )}
              >
                <option value="" disabled>
                  Select account type
                </option>
                {ACCOUNT_OPTIONS.map((opt) => (
                  <option key={opt.type} value={opt.type} className="text-navy">
                    {opt.title} — {opt.subtitle}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="signup-name" className="block text-xs font-semibold uppercase tracking-wide text-navy">
                  Full Name
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slategray" />
                  <Input
                    id="signup-name"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full legal name"
                    className="pl-9"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-email" className="block text-xs font-semibold uppercase tracking-wide text-navy">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slategray" />
                  <Input
                    id="signup-email"
                    type="email"
                    maxLength={180}
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="pl-9"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-phone" className="block text-xs font-semibold uppercase tracking-wide text-navy">
                  Mobile Number (10 digits)
                </label>
                <div className="relative">
                  <Phone className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slategray" />
                  <Input
                    id="signup-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
                    placeholder="9876543210"
                    className="pl-9"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-password" className="block text-xs font-semibold uppercase tracking-wide text-navy">
                  Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slategray" />
                  <Input
                    id="signup-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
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

              <div className="space-y-1.5">
                <label htmlFor="signup-confirm" className="block text-xs font-semibold uppercase tracking-wide text-navy">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slategray" />
                  <Input
                    id="signup-confirm"
                    type={showConfirm ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    className="pl-9 pr-10"
                    required
                  />
                  <button
                    type="button"
                    aria-label={showConfirm ? "Hide confirmation password" : "Show confirmation password"}
                    onClick={() => setShowConfirm((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-slategray hover:text-navy"
                  >
                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>

            <p className="text-xs text-slategray">
              Role assignment and branch/site/organization access are governed by your administrator. Admin accounts cannot be created via public signup.
            </p>

            <Button
              className="w-full"
              type="submit"
              isLoading={submitting}
              loadingText="Creating account..."
            >
              Create Account <ArrowRight className="h-4 w-4" />
            </Button>
          </form>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-navy/10 pt-5 text-sm">
          <span className="text-slategray">Already have an account?</span>
          <Link to="/login" className="font-semibold text-royal hover:underline">
            Sign in →
          </Link>
        </div>
      </Card>
    </AuthShell>
  );
}
