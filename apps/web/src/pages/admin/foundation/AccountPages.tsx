import { ROLE_LABELS, type Role } from "@sentricore/shared";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertCircle, CheckCircle2, MailCheck, ShieldAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { PageHeader } from "@/components/admin/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api, setToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";

export function AdminProfilePage() {
  const { user, refresh } = useAuth();

  const profileMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/auth/profile", { method: "PUT", json: body }),
    onSuccess: async () => {
      toast.success("Profile updated");
      await refresh();
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const passwordMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/auth/change-password", { method: "POST", json: body }),
    onSuccess: () => toast.success("Password changed. Other sessions have been revoked."),
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Account & Security"
        description="Manage your profile details, preferred language and password."
        breadcrumbs={[{ label: "Profile" }]}
      />
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardTitle className="mb-4">Account Profile</CardTitle>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              profileMutation.mutate({
                full_name: fd.get("full_name"),
                phone: fd.get("phone") || null,
                locale: fd.get("locale"),
              });
            }}
          >
            <div>
              <label className="mb-1 block text-xs font-medium">Email</label>
              <Input value={user?.email || ""} disabled />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Role</label>
              <Input value={user ? ROLE_LABELS[user.role as Role] : ""} disabled />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Full Name *</label>
              <Input name="full_name" defaultValue={user?.full_name || ""} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Phone</label>
              <Input name="phone" defaultValue={user?.phone || ""} />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Preferred Language</label>
              <select name="locale" defaultValue={user?.locale || "en"} className="h-10 w-full rounded-lg border border-navy/15 px-3 text-sm">
                <option value="en">English</option>
                <option value="hi">Hindi</option>
              </select>
            </div>
            <Button type="submit" isLoading={profileMutation.isPending} loadingText="Saving...">
              Save Profile
            </Button>
          </form>
        </Card>

        <Card>
          <CardTitle className="mb-4">Change Password</CardTitle>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              passwordMutation.mutate({
                currentPassword: fd.get("currentPassword"),
                newPassword: fd.get("newPassword"),
              });
              e.currentTarget.reset();
            }}
          >
            <div>
              <label className="mb-1 block text-xs font-medium">Current Password *</label>
              <Input name="currentPassword" type="password" required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">New Password (min 8 chars) *</label>
              <Input name="newPassword" type="password" minLength={8} required />
            </div>
            <Button type="submit" isLoading={passwordMutation.isPending} loadingText="Updating...">
              Update Password
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}

export function AdminUnauthorizedPage() {
  return (
    <Card className="mx-auto max-w-lg text-center">
      <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-rose-100 text-rose-600">
        <ShieldAlert className="h-6 w-6" />
      </div>
      <h1 className="font-display text-xl font-bold">Access Restricted</h1>
      <p className="mt-2 text-sm text-slategray">
        Your role does not have permission to access this module or action.
      </p>
      <div className="mt-4">
        <Link to="/app/admin/dashboard">
          <Button>Return to Command Center</Button>
        </Link>
      </div>
    </Card>
  );
}

export function AdminNotFoundPage() {
  return (
    <Card className="mx-auto max-w-lg text-center">
      <h1 className="font-display text-xl font-bold">Page Not Found</h1>
      <p className="mt-2 text-sm text-slategray">The requested Admin Portal route does not exist.</p>
      <div className="mt-4">
        <Link to="/app/admin/dashboard">
          <Button>Return to Command Center</Button>
        </Link>
      </div>
    </Card>
  );
}

export function AcceptInvitationPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { refresh, user: currentUser } = useAuth();
  const token = params.get("token") || "";
  const [manualToken, setManualToken] = useState(token);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");

  const activeToken = (token || manualToken).trim();

  const { data: info, isLoading, error } = useQuery({
    queryKey: ["invitation-inspect", activeToken],
    queryFn: () =>
      api<{
        valid: boolean;
        status: string;
        message?: string;
        invitation?: {
          id: string;
          email: string;
          fullName: string;
          role: string;
          roleLabel: string;
          designation: string;
          organizationName: string;
          inviterName: string;
          expiresAt: string;
          accountExists: boolean;
          crossOrgConflict: boolean;
        };
      }>(`/auth/invitation?token=${encodeURIComponent(activeToken)}`),
    enabled: activeToken.length >= 10,
    retry: false,
  });

  useEffect(() => {
    if (info?.invitation?.fullName) {
      setFullName(info.invitation.fullName);
    }
  }, [info?.invitation?.fullName]);

  const newAccountMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ token: string; redirectTo?: string }>("/auth/accept-invitation", { method: "POST", json: body }),
    onSuccess: async (res) => {
      setToken(res.token);
      await refresh();
      toast.success("Account activated");
      navigate(res.redirectTo || "/app", { replace: true });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const existingAccountMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ token: string; redirectTo?: string }>("/auth/accept-invitation-existing", { method: "POST", json: body }),
    onSuccess: async (res) => {
      setToken(res.token);
      await refresh();
      toast.success("Invitation accepted");
      navigate(res.redirectTo || "/app", { replace: true });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const inv = info?.invitation;
  const sessionMatchesInvite =
    Boolean(currentUser && inv && currentUser.email.toLowerCase() === inv.email.toLowerCase());

  return (
    <div className="mx-auto max-w-md py-12">
      <Card>
        <CardTitle className="mb-2">Accept SentriCore Invitation</CardTitle>
        <p className="mb-4 text-xs text-slategray">
          Join your authorized organization and portal securely using your single-use invitation link.
        </p>

        {!activeToken && (
          <div className="space-y-3">
            <Input
              value={manualToken}
              onChange={(e) => setManualToken(e.target.value)}
              placeholder="Paste invitation token"
            />
          </div>
        )}

        {activeToken.length >= 10 && isLoading && (
          <p className="py-4 text-xs text-slategray">Validating invitation link...</p>
        )}

        {activeToken.length >= 10 && error && (
          <div className="space-y-3 rounded-lg border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{(error as Error).message}</span>
            </div>
            <Link to="/login" className="inline-block font-semibold underline">
              Return to Sign In
            </Link>
          </div>
        )}

        {inv && (
          <div className="space-y-4">
            <div className="space-y-1 rounded-lg border border-navy/10 bg-slate-50 p-3 text-xs">
              <div><span className="text-slategray">Organization:</span> <strong>{inv.organizationName}</strong></div>
              <div><span className="text-slategray">Invited By:</span> <strong>{inv.inviterName}</strong></div>
              <div><span className="text-slategray">Role:</span> <strong>{inv.roleLabel}</strong> ({inv.designation})</div>
              <div><span className="text-slategray">Email:</span> <strong>{inv.email}</strong></div>
              <div><span className="text-slategray">Expires:</span> {new Date(inv.expiresAt).toLocaleString()}</div>
            </div>

            {inv.crossOrgConflict ? (
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
                This email belongs to a different organization and cannot accept this invitation automatically. Contact your administrator.
              </div>
            ) : inv.accountExists ? (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  existingAccountMutation.mutate({
                    token: activeToken,
                    password: sessionMatchesInvite ? undefined : password,
                  });
                }}
              >
                <p className="text-xs text-slategray">
                  An account already exists for <strong>{inv.email}</strong>.{" "}
                  {sessionMatchesInvite
                    ? "Confirm below to associate your signed-in account with this role."
                    : "Enter your existing account password to sign in and accept without overwriting your profile."}
                </p>
                {!sessionMatchesInvite && (
                  <Input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Existing Account Password"
                    required
                  />
                )}
                <Button
                  type="submit"
                  className="w-full"
                  isLoading={existingAccountMutation.isPending}
                  loadingText="Accepting..."
                >
                  Sign In &amp; Accept Invitation
                </Button>
              </form>
            ) : (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (password !== confirmPassword) {
                    toast.error("Passwords do not match");
                    return;
                  }
                  newAccountMutation.mutate({
                    token: activeToken,
                    full_name: fullName.trim() || undefined,
                    password,
                  });
                }}
              >
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Full Name"
                  required
                />
                <Input
                  type="password"
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Create Password (min 8 chars)"
                  required
                />
                <Input
                  type="password"
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm Password"
                  required
                />
                <Button
                  type="submit"
                  className="w-full"
                  isLoading={newAccountMutation.isPending}
                  loadingText="Activating..."
                >
                  Create Account &amp; Accept Invitation
                </Button>
              </form>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const urlToken = params.get("token") || "";
  const [mode, setMode] = useState<"link" | "otp">("link");
  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [linkSent, setLinkSent] = useState(false);
  const [otpSent, setOtpSent] = useState(false);

  const requestResetMutation = useMutation({
    mutationFn: (payload: { email: string; mode: "link" | "otp" }) =>
      api<{ ok: boolean; message: string }>("/auth/password-reset-request", { method: "POST", json: payload }),
    onSuccess: (res, vars) => {
      toast.success(res.message);
      if (vars.mode === "otp") setOtpSent(true);
      else setLinkSent(true);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const confirmTokenMutation = useMutation({
    mutationFn: (body: { token: string; newPassword: string }) =>
      api("/auth/password-reset-confirm", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Password reset complete. Please sign in.");
      navigate("/login");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const confirmOtpMutation = useMutation({
    mutationFn: (body: { email: string; code: string; newPassword: string }) =>
      api("/auth/password-reset-otp-confirm", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Password reset complete. Please sign in.");
      navigate("/login");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (urlToken) {
    return (
      <div className="mx-auto max-w-md py-12">
        <Card>
          <CardTitle className="mb-2">Set New Password</CardTitle>
          <p className="mb-4 text-xs text-slategray">Choose a strong new password for your account.</p>
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (newPassword !== confirmPassword) {
                toast.error("Passwords do not match");
                return;
              }
              confirmTokenMutation.mutate({ token: urlToken, newPassword });
            }}
          >
            <Input
              type="password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New Password (min 8 chars)"
              required
            />
            <Input
              type="password"
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm New Password"
              required
            />
            <Button type="submit" className="w-full" isLoading={confirmTokenMutation.isPending} loadingText="Resetting...">
              Reset Password
            </Button>
          </form>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-md py-12">
      <Card>
        <CardTitle className="mb-2">Recover Your Password</CardTitle>
        <p className="mb-4 text-xs text-slategray">Request a secure reset link or verify via a one-time OTP.</p>

        <div className="mb-4 flex gap-2">
          <Button
            type="button"
            size="sm"
            variant={mode === "link" ? "default" : "outline"}
            onClick={() => setMode("link")}
          >
            Reset Link via Email
          </Button>
          <Button
            type="button"
            size="sm"
            variant={mode === "otp" ? "default" : "outline"}
            onClick={() => setMode("otp")}
          >
            6-Digit OTP Reset
          </Button>
        </div>

        {mode === "link" ? (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              requestResetMutation.mutate({ email, mode: "link" });
            }}
          >
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Account Email Address"
              required
            />
            <Button type="submit" className="w-full" isLoading={requestResetMutation.isPending}>
              Send Password Reset Link
            </Button>
            {linkSent && (
              <p className="rounded bg-emerald-50 p-2.5 text-xs text-emerald-800">
                If an active account matches that email, reset instructions have been queued via our email provider.
              </p>
            )}
          </form>
        ) : (
          <div className="space-y-4">
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                requestResetMutation.mutate({ email, mode: "otp" });
              }}
            >
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="Account Email Address"
                required
              />
              <Button type="submit" variant="outline" className="w-full" isLoading={requestResetMutation.isPending}>
                {otpSent ? "Resend Verification OTP" : "Send 6-Digit OTP"}
              </Button>
            </form>

            {otpSent && (
              <form
                className="space-y-3 border-t border-navy/10 pt-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (newPassword !== confirmPassword) {
                    toast.error("Passwords do not match");
                    return;
                  }
                  confirmOtpMutation.mutate({ email, code: otpCode, newPassword });
                }}
              >
                <Input
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  maxLength={6}
                  placeholder="6-Digit OTP Code"
                  required
                />
                <Input
                  type="password"
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New Password (min 8 chars)"
                  required
                />
                <Input
                  type="password"
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Confirm New Password"
                  required
                />
                <Button type="submit" className="w-full" isLoading={confirmOtpMutation.isPending}>
                  Verify OTP &amp; Reset Password
                </Button>
              </form>
            )}
          </div>
        )}

        <div className="mt-4 text-center text-xs">
          <Link to="/login" className="text-royal hover:underline">
            Back to Sign In
          </Link>
        </div>
      </Card>
    </div>
  );
}

export function VerifyEmailPage() {
  const [params] = useSearchParams();
  const urlToken = params.get("token") || "";
  const [email, setEmail] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [verifiedDone, setVerifiedDone] = useState(false);

  const confirmLinkMutation = useMutation({
    mutationFn: (token: string) =>
      api<{ ok: boolean; message: string }>("/auth/email-verification/confirm", {
        method: "POST",
        json: { token },
      }),
    onSuccess: (res) => {
      setVerifiedDone(true);
      toast.success(res.message);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  useEffect(() => {
    if (urlToken) {
      confirmLinkMutation.mutate(urlToken);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlToken]);

  const requestLinkMutation = useMutation({
    mutationFn: (targetEmail: string) =>
      api<{ ok: boolean; message: string }>("/auth/email-verification/request", {
        method: "POST",
        json: { email: targetEmail },
      }),
    onSuccess: (res) => toast.success(res.message),
    onError: (err: Error) => toast.error(err.message),
  });

  const requestOtpMutation = useMutation({
    mutationFn: (targetEmail: string) =>
      api<{ ok: boolean; message: string }>("/auth/otp/request", {
        method: "POST",
        json: { email: targetEmail, purpose: "email_verification" },
      }),
    onSuccess: (res) => toast.success(res.message),
    onError: (err: Error) => toast.error(err.message),
  });

  const verifyOtpMutation = useMutation({
    mutationFn: (body: { email: string; code: string }) =>
      api("/auth/otp/verify", {
        method: "POST",
        json: { email: body.email, code: body.code, purpose: "email_verification" },
      }),
    onSuccess: () => {
      setVerifiedDone(true);
      toast.success("Email verified via OTP");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="mx-auto max-w-md py-12">
      <Card>
        <div className="mb-2 flex items-center gap-2">
          <MailCheck className="h-5 w-5 text-crimson" />
          <CardTitle>Verify Email Address</CardTitle>
        </div>

        {verifiedDone ? (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <span>Your email address has been verified successfully.</span>
            </div>
            <Link to="/login">
              <Button className="w-full">Continue to Sign In</Button>
            </Link>
          </div>
        ) : urlToken ? (
          <div className="space-y-3 text-xs text-slategray">
            {confirmLinkMutation.isPending && <p>Confirming your verification token...</p>}
            {confirmLinkMutation.isError && (
              <p className="rounded bg-rose-50 p-3 text-rose-800">
                {(confirmLinkMutation.error as Error).message}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs text-slategray">
              Request a verification email link or confirm using a 6-digit OTP sent to your email.
            </p>
            <Input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Account Email Address"
            />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                disabled={!email.trim() || requestLinkMutation.isPending}
                onClick={() => requestLinkMutation.mutate(email.trim())}
              >
                Send Verification Link
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!email.trim() || requestOtpMutation.isPending}
                onClick={() => requestOtpMutation.mutate(email.trim())}
              >
                Send Verification OTP
              </Button>
            </div>
            <form
              className="space-y-2 border-t border-navy/10 pt-3"
              onSubmit={(e) => {
                e.preventDefault();
                verifyOtpMutation.mutate({ email: email.trim(), code: otpCode.trim() });
              }}
            >
              <Input
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                maxLength={6}
                placeholder="Enter 6-digit OTP"
                required
              />
              <Button type="submit" className="w-full" isLoading={verifyOtpMutation.isPending}>
                Verify with OTP
              </Button>
            </form>
          </div>
        )}
      </Card>
    </div>
  );
}
