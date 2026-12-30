import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  History,
  Mail,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  Settings2,
  ShieldAlert,
} from "lucide-react";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { confirmAction } from "@/components/ui/confirm-modal";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

type TabKey = "templates" | "provider" | "logs";

type ProviderStatus = {
  provider: string;
  configured: boolean;
  enabled: boolean;
  status: "ready" | "unconfigured" | "disabled";
  missing: string[];
  fromEmail: string | null;
  fromName: string | null;
  replyToEmail: string | null;
  domainVerificationStatus: string;
  appBaseUrl: string;
  webhookConfigured: boolean;
  lastSuccessAt: string | null;
  lastFailureAt: string | null;
  lastFailureReason: string | null;
};

type BrandingSettings = {
  companyName: string;
  logoUrl: string;
  primaryColor: string;
  accentColor: string;
  supportEmail: string;
  footerText: string;
  copyrightText: string;
  appBaseUrl: string;
};

type EmailTemplateSummary = {
  id: string;
  templateKey: string;
  name: string;
  description: string;
  subjectTemplate: string;
  htmlTemplate: string;
  textTemplate: string;
  allowedVariables: string[];
  isActive: boolean;
  version: number;
  isCustomized: boolean;
  updatedAt: string | null;
};

type DeliveryLogItem = {
  id: string;
  category: string;
  templateKey: string;
  recipientEmail: string;
  recipientName: string | null;
  subject: string;
  provider: string;
  providerMessageId: string | null;
  status: string;
  attempts: number;
  maxAttempts: number;
  failureReason: string | null;
  canRetry: boolean;
  deliveredAt: string | null;
  createdAt: string;
};

export function EmailManagementPage() {
  const { user, can } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabKey>("templates");

  const { data: overview } = useQuery({
    queryKey: ["email-admin-overview"],
    queryFn: () =>
      api<{
        provider: ProviderStatus;
        branding: BrandingSettings;
        stats: { sent: number; delivered: number; failed: number; unconfigured: number; suppressed: number; queued: number };
      }>("/email/admin/overview"),
  });

  const { data: templatesRes } = useQuery({
    queryKey: ["email-admin-templates"],
    queryFn: () => api<{ templates: EmailTemplateSummary[] }>("/email/admin/templates"),
  });

  const [selectedKey, setSelectedKey] = useState<string>("email_verification");
  const { data: templateDetail } = useQuery({
    queryKey: ["email-admin-template", selectedKey],
    queryFn: () =>
      api<{
        template: EmailTemplateSummary;
        allowedVariables: string[];
        sampleData: Record<string, string>;
        versions: Array<{ id: string; version: number; subject_template: string; change_note: string | null; created_at: string; changed_by_name: string | null }>;
      }>(`/email/admin/templates/${selectedKey}`),
    enabled: Boolean(selectedKey),
  });

  const [subjectDraft, setSubjectDraft] = useState("");
  const [htmlDraft, setHtmlDraft] = useState("");
  const [textDraft, setTextDraft] = useState("");
  const [isActiveDraft, setIsActiveDraft] = useState(true);
  const [changeNote, setChangeNote] = useState("");
  const [testEmailAddress, setTestEmailAddress] = useState("");
  const [previewResult, setPreviewResult] = useState<{ subject: string; html: string; text: string } | null>(null);
  const [previewMode, setPreviewMode] = useState<"html" | "text">("html");

  useEffect(() => {
    if (templateDetail?.template) {
      setSubjectDraft(templateDetail.template.subjectTemplate);
      setHtmlDraft(templateDetail.template.htmlTemplate);
      setTextDraft(templateDetail.template.textTemplate);
      setIsActiveDraft(templateDetail.template.isActive);
      setPreviewResult(null);
    }
  }, [templateDetail?.template]);

  const previewMutation = useMutation({
    mutationFn: (opts?: { sendTestTo?: string }) =>
      api<{
        preview: { subject: string; html: string; text: string };
        testSend?: { ok: boolean; status: string; message: string };
      }>(`/email/admin/templates/${selectedKey}/preview`, {
        method: "POST",
        json: {
          subjectTemplate: subjectDraft,
          htmlTemplate: htmlDraft,
          textTemplate: textDraft,
          sendTestTo: opts?.sendTestTo,
        },
      }),
    onSuccess: (res, vars) => {
      setPreviewResult(res.preview);
      if (vars?.sendTestTo) {
        if (res.testSend?.ok) toast.success(`Test email dispatched to ${vars.sendTestTo}`);
        else toast.error(res.testSend?.message || "Test email not sent");
        void qc.invalidateQueries({ queryKey: ["email-admin-logs"] });
        void qc.invalidateQueries({ queryKey: ["email-admin-overview"] });
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const saveTemplateMutation = useMutation({
    mutationFn: () =>
      api(`/email/admin/templates/${selectedKey}`, {
        method: "PUT",
        json: {
          subjectTemplate: subjectDraft,
          htmlTemplate: htmlDraft,
          textTemplate: textDraft,
          isActive: isActiveDraft,
          changeNote: changeNote.trim() || undefined,
        },
      }),
    onSuccess: () => {
      toast.success("Email template saved");
      setChangeNote("");
      void qc.invalidateQueries({ queryKey: ["email-admin-templates"] });
      void qc.invalidateQueries({ queryKey: ["email-admin-template", selectedKey] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const restoreDefaultMutation = useMutation({
    mutationFn: () =>
      api(`/email/admin/templates/${selectedKey}/restore-default`, { method: "POST" }),
    onSuccess: () => {
      toast.success("System default template restored");
      void qc.invalidateQueries({ queryKey: ["email-admin-templates"] });
      void qc.invalidateQueries({ queryKey: ["email-admin-template", selectedKey] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  // Provider & branding state
  const [providerForm, setProviderForm] = useState({
    provider: "resend",
    fromEmail: "",
    fromName: "",
    replyToEmail: "",
    appBaseUrl: "",
    isEnabled: true,
  });
  const [testRecipient, setTestRecipient] = useState("");
  const [brandingForm, setBrandingForm] = useState({
    companyName: "",
    logoUrl: "",
    primaryColor: "#7f1d1d",
    accentColor: "#0f172a",
    supportEmail: "",
    footerText: "",
    copyrightText: "",
  });

  useEffect(() => {
    if (overview?.provider) {
      setProviderForm({
        provider: overview.provider.provider,
        fromEmail: overview.provider.fromEmail || "",
        fromName: overview.provider.fromName || "",
        replyToEmail: overview.provider.replyToEmail || "",
        appBaseUrl: overview.provider.appBaseUrl || "",
        isEnabled: overview.provider.enabled,
      });
    }
    if (overview?.branding) {
      setBrandingForm({
        companyName: overview.branding.companyName || "",
        logoUrl: overview.branding.logoUrl || "",
        primaryColor: overview.branding.primaryColor || "#7f1d1d",
        accentColor: overview.branding.accentColor || "#0f172a",
        supportEmail: overview.branding.supportEmail || "",
        footerText: overview.branding.footerText || "",
        copyrightText: overview.branding.copyrightText || "",
      });
    }
  }, [overview]);

  const canManageProvider = user?.role === "super_admin" || can("administration", "manage_permissions");
  const provider = overview?.provider;
  const selectedProviderIsSaved = provider?.provider === providerForm.provider;

  const saveProviderMutation = useMutation({
    mutationFn: () => api("/email/admin/provider", { method: "PUT", json: providerForm }),
    onSuccess: () => {
      toast.success("Email provider settings updated");
      void qc.invalidateQueries({ queryKey: ["email-admin-overview"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const verifyDomainMutation = useMutation({
    mutationFn: () =>
      api<{ verification: { status: string; details?: string } }>("/email/admin/provider/verify-domain", {
        method: "POST",
      }),
    onSuccess: (res) => {
      toast.success(`Domain status: ${res.verification.status}`);
      void qc.invalidateQueries({ queryKey: ["email-admin-overview"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });
  const verifyConnectionMutation = useMutation({
    mutationFn: () => api<{ verification: { ok: boolean; details: string } }>("/email/admin/provider/verify-connection", { method: "POST" }),
    onSuccess: (res) => toast[res.verification.ok ? "success" : "error"](res.verification.details),
  });
  const testEmailMutation = useMutation({
    mutationFn: () => api<{ delivery: { ok: boolean; message: string } }>("/email/admin/provider/test-email", { method: "POST", json: { to: testRecipient } }),
    onSuccess: (res) => toast[res.delivery.ok ? "success" : "error"](res.delivery.message),
    onError: (err: Error) => toast.error(err.message),
  });

  const saveBrandingMutation = useMutation({
    mutationFn: () => api("/email/admin/branding", { method: "PUT", json: brandingForm }),
    onSuccess: () => {
      toast.success("Email branding updated");
      void qc.invalidateQueries({ queryKey: ["email-admin-overview"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  // Delivery logs filters & pagination
  const [logPage, setLogPage] = useState(1);
  const [logPageSize, setLogPageSize] = useState(25);
  const [logStatus, setLogStatus] = useState("all");
  const [logCategory, setLogCategory] = useState("all");
  const [logSearch, setLogSearch] = useState("");

  const { data: logsRes, isLoading: logsLoading } = useQuery({
    queryKey: ["email-admin-logs", logPage, logPageSize, logStatus, logCategory, logSearch],
    queryFn: () => {
      const qs = new URLSearchParams({
        page: String(logPage),
        pageSize: String(logPageSize),
        status: logStatus,
        category: logCategory,
        search: logSearch,
      });
      return api<{ items: DeliveryLogItem[]; total: number; page: number; pageSize: number }>(
        `/email/admin/logs?${qs.toString()}`,
      );
    },
    enabled: tab === "logs",
  });

  const retryLogMutation = useMutation({
    mutationFn: (id: string) =>
      api<{ ok: boolean; status: string; message: string }>(`/email/admin/logs/${id}/retry`, {
        method: "POST",
      }),
    onSuccess: (res) => {
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
      void qc.invalidateQueries({ queryKey: ["email-admin-logs"] });
      void qc.invalidateQueries({ queryKey: ["email-admin-overview"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Email Management"
        description="Provider status, reusable email templates, and delivery audit logs."
        breadcrumbs={[{ label: "Administration", to: "/app/admin/settings/users" }, { label: "Email Management" }]}
      />

      {provider && !provider.configured && (
        <Card className="border-amber-300 bg-amber-50/90 text-amber-950">
          <div className="flex flex-wrap items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="space-y-1 text-sm">
              <p className="font-semibold">Configuration Required — Emails Are Not Being Sent Externally</p>
              <p className="text-xs text-amber-900">
                Missing required server environment configuration: <code>{provider.missing.join(", ")}</code>.
                Template previews work normally, and outbox requests are recorded honestly as{" "}
                <code>unconfigured</code> instead of faking delivery.
              </p>
            </div>
          </div>
        </Card>
      )}

      {provider && provider.configured && (
        <Card className="border-emerald-200 bg-emerald-50/70">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-emerald-950">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span className="font-medium">
                Resend Provider {provider.enabled ? "Ready" : "Paused"} ({provider.fromEmail})
              </span>
            </div>
            <div className="flex gap-4 text-xs text-emerald-900">
              <span>Sent: {overview?.stats.sent ?? 0}</span>
              <span>Delivered: {overview?.stats.delivered ?? 0}</span>
              <span>Failed: {overview?.stats.failed ?? 0}</span>
            </div>
          </div>
        </Card>
      )}

      <div className="flex flex-wrap gap-2 border-b border-navy/10 pb-2">
        {(
          [
            { key: "templates", label: "Email Templates", icon: Mail },
            { key: "provider", label: "Provider & Branding", icon: Settings2 },
            { key: "logs", label: "Delivery Logs", icon: History },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <Button
            key={key}
            size="sm"
            variant={tab === key ? "default" : "outline"}
            onClick={() => setTab(key)}
            className="gap-1.5"
          >
            <Icon className="h-4 w-4" />
            {label}
          </Button>
        ))}
      </div>

      {tab === "templates" && (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-2 lg:col-span-4">
            <Card>
              <CardTitle className="mb-3 text-sm">Centralized Email Templates</CardTitle>
              <div className="space-y-2">
                {(templatesRes?.templates ?? []).map((tpl) => {
                  const active = tpl.templateKey === selectedKey;
                  return (
                    <button
                      key={tpl.templateKey}
                      type="button"
                      onClick={() => setSelectedKey(tpl.templateKey)}
                      className={`w-full rounded-lg border p-3 text-left transition ${
                        active
                          ? "border-crimson bg-crimson/5"
                          : "border-navy/10 hover:border-navy/30"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-navy">{tpl.name}</span>
                        <StatusBadge status={tpl.isActive ? "active" : "inactive"} />
                      </div>
                      <p className="mt-1 text-xs text-slategray">{tpl.description}</p>
                      <p className="mt-1 text-[11px] text-slategray">
                        v{tpl.version} • {tpl.isCustomized ? "Customized" : "System Default"}
                      </p>
                    </button>
                  );
                })}
              </div>
            </Card>

            {templateDetail && (
              <Card>
                <CardTitle className="mb-2 text-sm">Allowed Placeholders</CardTitle>
                <p className="mb-2 text-xs text-slategray">
                  Click any token to append it to the HTML body. Unknown placeholders are rejected.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {templateDetail.allowedVariables.map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setHtmlDraft((prev) => `${prev}{{${v}}}`)}
                      className="rounded border border-navy/15 bg-slate-50 px-2 py-0.5 font-mono text-[11px] text-navy hover:bg-slate-100"
                    >
                      {`{{${v}}}`}
                    </button>
                  ))}
                </div>
              </Card>
            )}
          </div>

          <div className="space-y-4 lg:col-span-8">
            <Card>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>{templateDetail?.template.name || "Template Editor"}</CardTitle>
                  <p className="text-xs text-slategray">{templateDetail?.template.description}</p>
                </div>
                <label className="flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={isActiveDraft}
                    onChange={(e) => setIsActiveDraft(e.target.checked)}
                  />
                  Template Active
                </label>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-navy">Email Subject</label>
                  <Input
                    value={subjectDraft}
                    onChange={(e) => setSubjectDraft(e.target.value)}
                    placeholder="Subject template..."
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-navy">HTML Body Content</label>
                  <textarea
                    rows={10}
                    value={htmlDraft}
                    onChange={(e) => setHtmlDraft(e.target.value)}
                    className="w-full rounded-lg border border-navy/15 p-3 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-crimson/20"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-navy">Plain-Text Alternative</label>
                  <textarea
                    rows={5}
                    value={textDraft}
                    onChange={(e) => setTextDraft(e.target.value)}
                    className="w-full rounded-lg border border-navy/15 p-3 font-mono text-xs focus:outline-none focus:ring-2 focus:ring-crimson/20"
                  />
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  <Input
                    value={changeNote}
                    onChange={(e) => setChangeNote(e.target.value)}
                    placeholder="Revision note (optional)"
                  />
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => previewMutation.mutate(undefined)}
                      disabled={previewMutation.isPending}
                    >
                      <Eye className="h-4 w-4" /> Test Preview
                    </Button>
                    {can("administration", "edit") && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          disabled={restoreDefaultMutation.isPending}
                          onClick={async () => {
                            const ok = await confirmAction({
                              title: "Restore Default Template?",
                              description: `Revert "${templateDetail?.template.name}" back to the built-in system default? Previous revisions remain in version history.`,
                              confirmText: "Restore Default",
                              variant: "warning",
                            });
                            if (ok) restoreDefaultMutation.mutate();
                          }}
                        >
                          <RotateCcw className="h-4 w-4" /> Restore Default
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          className="gap-1.5"
                          disabled={saveTemplateMutation.isPending}
                          onClick={async () => {
                            const ok = await confirmAction({
                              title: "Save Email Template?",
                              description: `Save updates to "${templateDetail?.template.name}" (creates version ${(templateDetail?.template.version || 1) + 1})?`,
                              confirmText: "Save Changes",
                            });
                            if (ok) saveTemplateMutation.mutate();
                          }}
                        >
                          <Save className="h-4 w-4" /> Save Changes
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </Card>

            {previewResult && (
              <Card>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm">Sample Preview</CardTitle>
                    <p className="text-xs text-slategray">Subject: {previewResult.subject}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant={previewMode === "html" ? "default" : "outline"}
                      onClick={() => setPreviewMode("html")}
                    >
                      HTML
                    </Button>
                    <Button
                      size="sm"
                      variant={previewMode === "text" ? "default" : "outline"}
                      onClick={() => setPreviewMode("text")}
                    >
                      Plain Text
                    </Button>
                  </div>
                </div>
                {previewMode === "html" ? (
                  <iframe
                    title="Email preview"
                    sandbox=""
                    srcDoc={previewResult.html}
                    className="h-[440px] w-full rounded-lg border border-navy/15 bg-slate-100"
                  />
                ) : (
                  <pre className="whitespace-pre-wrap rounded-lg border border-navy/15 bg-slate-50 p-4 font-mono text-xs text-navy">
                    {previewResult.text}
                  </pre>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-navy/10 pt-3">
                  <Input
                    type="email"
                    value={testEmailAddress}
                    onChange={(e) => setTestEmailAddress(e.target.value)}
                    placeholder="Optional: send sample test email to address..."
                    className="max-w-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1.5"
                    disabled={!testEmailAddress.trim() || previewMutation.isPending}
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: "Send Test Email?",
                        description: `Send sample test email using "${templateDetail?.template.name}" to ${testEmailAddress}?`,
                        confirmText: "Send Test Email",
                      });
                      if (ok) previewMutation.mutate({ sendTestTo: testEmailAddress.trim() });
                    }}
                  >
                    <Send className="h-3.5 w-3.5" /> Send Test Email
                  </Button>
                </div>
              </Card>
            )}

            {(templateDetail?.versions ?? []).length > 0 && (
              <Card>
                <CardTitle className="mb-2 text-sm">Version History</CardTitle>
                <div className="space-y-1.5 text-xs">
                  {templateDetail?.versions.map((v) => (
                    <div key={v.id} className="flex items-center justify-between border-b border-navy/10 py-1.5 last:border-0">
                      <div>
                        <span className="font-semibold">v{v.version}</span> — {v.subject_template}
                        {v.change_note && <span className="ml-2 text-slategray">({v.change_note})</span>}
                      </div>
                      <span className="text-slategray">
                        {v.changed_by_name || "System"} • {new Date(v.created_at).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        </div>
      )}

      {tab === "provider" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <CardTitle>Email Provider Configuration</CardTitle>
              <StatusBadge status={provider?.status || "unconfigured"} />
            </div>

            <div className="mb-4 space-y-2 rounded-lg border border-navy/10 bg-slate-50 p-3 text-xs">
              <div className="flex justify-between">
                <span className="text-slategray">Active Adapter</span>
                <span className="font-semibold">
                  {provider?.provider === "gmail-smtp" ? "Gmail SMTP" : provider?.provider === "resend" ? "Resend" : "Loading"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slategray">Server Credentials</span>
                <span className="font-semibold">
                  {provider?.missing.length ? `Missing: ${provider.missing.join(", ")}` : "Configured (Hidden)"}
                </span>
              </div>
              {provider?.provider === "resend" && <div className="flex justify-between">
                <span className="text-slategray">EMAIL_WEBHOOK_SECRET (Env)</span>
                <span className="font-semibold">
                  {provider?.webhookConfigured ? "Configured (Hidden)" : "Not Set"}
                </span>
              </div>}
              <div className="flex justify-between">
                <span className="text-slategray">Domain Verification</span>
                <span className="font-semibold capitalize">{provider?.domainVerificationStatus || "unknown"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slategray">Last Successful Delivery</span>
                <span>{provider?.lastSuccessAt ? new Date(provider.lastSuccessAt).toLocaleString() : "None yet"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slategray">Last Delivery Failure</span>
                <span>{provider?.lastFailureAt ? new Date(provider.lastFailureAt).toLocaleString() : "None"}</span>
              </div>
              {provider?.lastFailureReason && (
                <div className="rounded bg-rose-50 p-2 text-rose-800">
                  Last error: {provider.lastFailureReason}
                </div>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Provider</label>
                <select className="h-10 w-full rounded-md border border-navy/20 bg-white px-3 text-sm" value={providerForm.provider}
                  disabled={!canManageProvider} onChange={(e) => setProviderForm((p) => ({ ...p, provider: e.target.value }))}>
                  <option value="resend">Resend</option><option value="gmail-smtp">Gmail SMTP</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">{providerForm.provider === "gmail-smtp" ? "Sender Email (Gmail account)" : "Sender Email (Override / Display)"}</label>
                <Input
                  value={providerForm.fromEmail}
                  onChange={(e) => setProviderForm((p) => ({ ...p, fromEmail: e.target.value }))}
                  placeholder="noreply@yourdomain.com"
                  disabled={!canManageProvider}
                />
                {providerForm.provider === "gmail-smtp" && <p className="mt-1 text-xs text-slategray">Gmail SMTP always sends from GMAIL_SMTP_USER. The saved sender override is used by Resend.</p>}
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Sender Display Name</label>
                <Input
                  value={providerForm.fromName}
                  onChange={(e) => setProviderForm((p) => ({ ...p, fromName: e.target.value }))}
                  placeholder="RajCommando Security"
                  disabled={!canManageProvider}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Reply-To Email</label>
                <Input
                  value={providerForm.replyToEmail}
                  onChange={(e) => setProviderForm((p) => ({ ...p, replyToEmail: e.target.value }))}
                  placeholder="support@yourdomain.com"
                  disabled={!canManageProvider}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Application Base URL</label>
                <Input
                  value={providerForm.appBaseUrl}
                  onChange={(e) => setProviderForm((p) => ({ ...p, appBaseUrl: e.target.value }))}
                  placeholder="https://your-portal-url.com"
                  disabled={!canManageProvider}
                />
              </div>
              <label className="flex items-center gap-2 text-xs font-medium">
                <input
                  type="checkbox"
                  checked={providerForm.isEnabled}
                  disabled={!canManageProvider}
                  onChange={(e) => setProviderForm((p) => ({ ...p, isEnabled: e.target.checked }))}
                />
                Enable Outbound Email Sending
              </label>

              {canManageProvider ? (
                <div className="flex flex-wrap gap-2 pt-2">
                  {providerForm.provider === "resend" && <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => verifyDomainMutation.mutate()}
                    disabled={verifyDomainMutation.isPending}
                    className="gap-1.5"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Verify Sender Domain
                  </Button>}
                  {providerForm.provider === "gmail-smtp" && <Button type="button" variant="outline" size="sm"
                    onClick={() => verifyConnectionMutation.mutate()} disabled={!selectedProviderIsSaved || verifyConnectionMutation.isPending}>Verify SMTP Connection</Button>}
                  <Input type="email" value={testRecipient} onChange={(e) => setTestRecipient(e.target.value)} placeholder="Test recipient email" className="w-52" />
                  <Button type="button" variant="outline" size="sm" onClick={() => testEmailMutation.mutate()}
                    disabled={!selectedProviderIsSaved || !testRecipient || testEmailMutation.isPending}>Send Test Email</Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={saveProviderMutation.isPending}
                    onClick={async () => {
                      const ok = await confirmAction({
                        title: "Update Email Provider Settings?",
                        description: "Save email sender defaults and delivery status settings for this organization?",
                        confirmText: "Save Provider Settings",
                      });
                      if (ok) saveProviderMutation.mutate();
                    }}
                    className="gap-1.5"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Settings
                  </Button>
                  {!selectedProviderIsSaved && <span className="w-full text-xs text-amber-700">Save provider selection before testing delivery.</span>}
                </div>
              ) : (
                <p className="flex items-center gap-1.5 text-xs text-slategray">
                  <ShieldAlert className="h-4 w-4" /> Super Admin permission required to modify provider settings.
                </p>
              )}
            </div>
          </Card>

          <Card>
            <CardTitle className="mb-4">Shared Email Layout & Branding</CardTitle>
            <div className="space-y-3">
              <div>
                <label className="mb-1 block text-xs font-medium">Company Name</label>
                <Input
                  value={brandingForm.companyName}
                  onChange={(e) => setBrandingForm((b) => ({ ...b, companyName: e.target.value }))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Logo URL (HTTPS)</label>
                <Input
                  value={brandingForm.logoUrl}
                  onChange={(e) => setBrandingForm((b) => ({ ...b, logoUrl: e.target.value }))}
                  placeholder="https://..."
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium">Primary Color</label>
                  <Input
                    value={brandingForm.primaryColor}
                    onChange={(e) => setBrandingForm((b) => ({ ...b, primaryColor: e.target.value }))}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium">Accent Color</label>
                  <Input
                    value={brandingForm.accentColor}
                    onChange={(e) => setBrandingForm((b) => ({ ...b, accentColor: e.target.value }))}
                  />
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Support Email</label>
                <Input
                  value={brandingForm.supportEmail}
                  onChange={(e) => setBrandingForm((b) => ({ ...b, supportEmail: e.target.value }))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Footer Notice</label>
                <Input
                  value={brandingForm.footerText}
                  onChange={(e) => setBrandingForm((b) => ({ ...b, footerText: e.target.value }))}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium">Copyright Text</label>
                <Input
                  value={brandingForm.copyrightText}
                  onChange={(e) => setBrandingForm((b) => ({ ...b, copyrightText: e.target.value }))}
                />
              </div>
              {can("administration", "edit") && (
                <Button
                  type="button"
                  size="sm"
                  disabled={saveBrandingMutation.isPending}
                  onClick={async () => {
                    const ok = await confirmAction({
                      title: "Save Email Branding?",
                      description: "Apply these branding changes across all outgoing email templates?",
                      confirmText: "Save Branding",
                    });
                    if (ok) saveBrandingMutation.mutate();
                  }}
                  className="gap-1.5"
                >
                  <Save className="h-3.5 w-3.5" /> Save Branding
                </Button>
              )}
            </div>
          </Card>
        </div>
      )}

      {tab === "logs" && (
        <Card>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <CardTitle>Email Delivery Logs</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={logSearch}
                onChange={(e) => {
                  setLogSearch(e.target.value);
                  setLogPage(1);
                }}
                placeholder="Search recipient, subject, provider ID..."
                className="w-60"
              />
              <select
                value={logCategory}
                onChange={(e) => {
                  setLogCategory(e.target.value);
                  setLogPage(1);
                }}
                className="h-10 rounded-lg border border-navy/15 px-3 text-sm"
              >
                <option value="all">All Categories</option>
                <option value="email_verification">Email Verification</option>
                <option value="otp_verification">OTP Verification</option>
                <option value="password_reset">Password Reset</option>
                <option value="user_invitation">User Invitation</option>
                <option value="site_update">Site Update</option>
                <option value="test">Test Preview</option>
              </select>
              <select
                value={logStatus}
                onChange={(e) => {
                  setLogStatus(e.target.value);
                  setLogPage(1);
                }}
                className="h-10 rounded-lg border border-navy/15 px-3 text-sm"
              >
                <option value="all">All Statuses</option>
                <option value="sent">Sent</option>
                <option value="delivered">Delivered</option>
                <option value="failed">Failed</option>
                <option value="bounced">Bounced</option>
                <option value="unconfigured">Unconfigured</option>
                <option value="suppressed">Suppressed</option>
              </select>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setLogSearch("");
                  setLogStatus("all");
                  setLogCategory("all");
                  setLogPage(1);
                }}
              >
                Clear
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-navy/10 text-slategray">
                  <th className="py-2 pr-3">Recipient</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Subject</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Provider ID</th>
                  <th className="py-2 pr-3">Created</th>
                  <th className="py-2 pr-3">Reason / Action</th>
                </tr>
              </thead>
              <tbody>
                {logsLoading ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slategray">
                      Loading delivery logs...
                    </td>
                  </tr>
                ) : (logsRes?.items ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 text-center text-slategray">
                      No email delivery records match your filters.
                    </td>
                  </tr>
                ) : (
                  logsRes?.items.map((item) => (
                    <tr key={item.id} className="border-b border-navy/10 last:border-0">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-navy">{item.recipientEmail}</div>
                        {item.recipientName && <div className="text-[11px] text-slategray">{item.recipientName}</div>}
                      </td>
                      <td className="py-2.5 pr-3 capitalize">{item.category.replace(/_/g, " ")}</td>
                      <td className="py-2.5 pr-3">{item.subject}</td>
                      <td className="py-2.5 pr-3">
                        <StatusBadge status={item.status} />
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-slategray">
                        {item.providerMessageId || "—"}
                      </td>
                      <td className="py-2.5 pr-3 text-slategray">
                        <div>{new Date(item.createdAt).toLocaleString()}</div>
                        {item.deliveredAt && (
                          <div className="text-[11px] text-emerald-700">
                            Delivered: {new Date(item.deliveredAt).toLocaleString()}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 pr-3">
                        {item.failureReason && (
                          <p className="mb-1 max-w-xs text-[11px] text-rose-700">{item.failureReason}</p>
                        )}
                        {item.canRetry && can("administration", "edit") && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={retryLogMutation.isPending}
                            onClick={() => retryLogMutation.mutate(item.id)}
                          >
                            Retry
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-navy/10 pt-3 text-xs text-slategray">
            <div>
              Total: {logsRes?.total ?? 0} records • Page {logPage}
            </div>
            <div className="flex items-center gap-2">
              <select
                value={logPageSize}
                onChange={(e) => {
                  setLogPageSize(Number(e.target.value));
                  setLogPage(1);
                }}
                className="h-8 rounded border border-navy/15 px-2 text-xs"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
              <Button
                size="sm"
                variant="outline"
                disabled={logPage <= 1}
                onClick={() => setLogPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={(logPage * logPageSize) >= (logsRes?.total ?? 0)}
                onClick={() => setLogPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
