import { ROLE_LABELS, type Role } from "@sentricore/shared";
import { useMutation } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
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
            <Button type="submit" disabled={profileMutation.isPending}>
              {profileMutation.isPending ? "Saving..." : "Save Profile"}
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
            <Button type="submit" disabled={passwordMutation.isPending}>
              {passwordMutation.isPending ? "Updating..." : "Update Password"}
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
  const { refresh } = useAuth();
  const token = params.get("token") || "";

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ token: string }>("/auth/accept-invitation", { method: "POST", json: body }),
    onSuccess: async (res) => {
      setToken(res.token);
      await refresh();
      toast.success("Account activated");
      navigate("/app/admin/dashboard");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="mx-auto max-w-md py-12">
      <Card>
        <CardTitle className="mb-2">Accept Admin Invitation</CardTitle>
        <p className="mb-4 text-xs text-slategray">Set your password to activate your RajCommando account.</p>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            mutation.mutate({
              token: fd.get("token"),
              full_name: fd.get("full_name") || undefined,
              password: fd.get("password"),
            });
          }}
        >
          <Input name="token" placeholder="Invitation Token" defaultValue={token} required />
          <Input name="full_name" placeholder="Full Name (optional override)" />
          <Input name="password" type="password" minLength={8} placeholder="Create Password (min 8 chars)" required />
          <Button type="submit" className="w-full" disabled={mutation.isPending}>
            {mutation.isPending ? "Activating..." : "Activate Account"}
          </Button>
        </form>
      </Card>
    </div>
  );
}

export function ResetPasswordPage() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get("token") || "";

  const mutation = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api("/auth/password-reset-confirm", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Password reset complete. Please sign in.");
      navigate("/login/admin");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="mx-auto max-w-md py-12">
      <Card>
        <CardTitle className="mb-2">Reset Password</CardTitle>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            mutation.mutate({ token: fd.get("token"), newPassword: fd.get("newPassword") });
          }}
        >
          <Input name="token" placeholder="Reset Token" defaultValue={token} required />
          <Input name="newPassword" type="password" minLength={8} placeholder="New Password" required />
          <Button type="submit" className="w-full" disabled={mutation.isPending}>
            Reset Password
          </Button>
        </form>
      </Card>
    </div>
  );
}
