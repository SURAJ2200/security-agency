import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Mail, Phone, Shield, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { useClientPortal } from "@/components/layout/ClientLayout";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormSkeleton } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api } from "@/lib/api";

export function ClientOrganizationPage() {
  const { canClient, selectedClientId, session } = useClientPortal();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"profile" | "contacts" | "users" | "manager">("profile");

  const [editingOrg, setEditingOrg] = useState(false);
  const [orgForm, setOrgForm] = useState({ display_name: "", email: "", phone: "" });

  const [addingContact, setAddingContact] = useState(false);
  const [contactForm, setContactForm] = useState({
    name: "",
    designation: "",
    email: "",
    phone: "",
    site_id: "",
    contact_type: "site",
  });

  const [invitingUser, setInvitingUser] = useState(false);
  const [inviteForm, setInviteForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    role: "client_site_manager" as "client_site_manager" | "client_org_admin",
    siteIds: [] as string[],
  });

  const cidParam = selectedClientId ? `?clientId=${encodeURIComponent(selectedClientId)}` : "";

  const { data: orgData, isLoading: orgLoading } = useQuery({
    queryKey: ["client-organization", selectedClientId],
    queryFn: () => api<{ organization: any; stats: { activeSites: number; activeContracts: number } }>(`/client/organization${cidParam}`),
  });

  const { data: contactsData } = useQuery({
    queryKey: ["client-contacts", selectedClientId],
    queryFn: () => api<{ contacts: any[] }>(`/client/contacts${cidParam}`),
    enabled: tab === "contacts",
  });

  const { data: usersData } = useQuery({
    queryKey: ["client-users", selectedClientId],
    queryFn: () => api<{ users: any[] }>(`/client/users${cidParam}`),
    enabled: tab === "users" && canClient("client.users.manage"),
  });

  const updateOrgMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api(`/client/organization${cidParam}`, { method: "PATCH", json: body }),
    onSuccess: () => {
      toast.success("Organization contact details updated");
      setEditingOrg(false);
      void qc.invalidateQueries({ queryKey: ["client-organization"] });
      void qc.invalidateQueries({ queryKey: ["client-session"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const addContactMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api(`/client/contacts${cidParam}`, { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Contact added");
      setAddingContact(false);
      setContactForm({ name: "", designation: "", email: "", phone: "", site_id: "", contact_type: "site" });
      void qc.invalidateQueries({ queryKey: ["client-contacts"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const archiveContactMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api(`/client/contacts/${id}${cidParam}`, { method: "PATCH", json: { status } }),
    onSuccess: () => {
      toast.success("Contact updated");
      void qc.invalidateQueries({ queryKey: ["client-contacts"] });
    },
  });

  const inviteMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api(`/client/users/invite${cidParam}`, { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Client user invited and activated");
      setInvitingUser(false);
      setInviteForm({ fullName: "", email: "", phone: "", role: "client_site_manager", siteIds: [] });
      void qc.invalidateQueries({ queryKey: ["client-users"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const toggleUserMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      api(`/client/users/${id}${cidParam}`, { method: "PATCH", json: { isActive } }),
    onSuccess: () => {
      toast.success("User access updated");
      void qc.invalidateQueries({ queryKey: ["client-users"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const org = orgData?.organization;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Organization"
        description="Manage your organization profile, authorized contacts, delegated site managers, and RajCommando account manager."
        breadcrumbs={[{ label: "Client Portal", to: "/app/client/dashboard" }, { label: "My Organization" }]}
      />

      <div className="flex flex-wrap gap-2 border-b border-navy/10 pb-3">
        {[
          { id: "profile", label: "Company Profile" },
          { id: "contacts", label: "Contacts" },
          ...(canClient("client.users.manage") ? [{ id: "users", label: "Client Users" }] : []),
          { id: "manager", label: "Account Manager" },
        ].map((t) => (
          <Button
            key={t.id}
            size="sm"
            variant={tab === t.id ? "default" : "outline"}
            onClick={() => setTab(t.id as any)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {tab === "profile" && (
        orgLoading ? (
          <FormSkeleton fields={4} columns={2} withSubmit={false} />
        ) : org ? (
          <Card>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-navy text-gold">
                  <Building2 className="h-6 w-6" />
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold">{org.display_name || org.name}</h2>
                  <p className="text-xs text-slategray">
                    {org.legal_name || org.name} · {org.client_code || org.id}
                  </p>
                </div>
              </div>
              {canClient("client.organization.update") && !editingOrg && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setOrgForm({
                      display_name: org.display_name || org.name || "",
                      email: org.email || "",
                      phone: org.phone || "",
                    });
                    setEditingOrg(true);
                  }}
                >
                  Edit Contact Info
                </Button>
              )}
            </div>

            {editingOrg ? (
              <form
                className="grid gap-3 sm:grid-cols-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  updateOrgMutation.mutate(orgForm);
                }}
              >
                <Input
                  value={orgForm.display_name}
                  onChange={(e) => setOrgForm((f) => ({ ...f, display_name: e.target.value }))}
                  placeholder="Display Name *"
                  required
                />
                <Input
                  type="email"
                  value={orgForm.email}
                  onChange={(e) => setOrgForm((f) => ({ ...f, email: e.target.value }))}
                  placeholder="Company Email"
                />
                <Input
                  value={orgForm.phone}
                  onChange={(e) => setOrgForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="Contact Number"
                />
                <div className="col-span-full flex justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setEditingOrg(false)}>Cancel</Button>
                  <Button type="submit" disabled={updateOrgMutation.isPending}>Save Changes</Button>
                </div>
              </form>
            ) : (
              <dl className="grid gap-4 border-t border-navy/10 pt-4 text-sm sm:grid-cols-3">
                <div><dt className="text-xs text-slategray">Industry</dt><dd className="font-medium">{org.industry || "—"}</dd></div>
                <div><dt className="text-xs text-slategray">GSTIN</dt><dd className="font-medium">{org.gstin || "—"}</dd></div>
                <div><dt className="text-xs text-slategray">Status</dt><dd><StatusBadge status={org.status || "active"} /></dd></div>
                <div><dt className="text-xs text-slategray">Company Email</dt><dd className="font-medium">{org.email || "—"}</dd></div>
                <div><dt className="text-xs text-slategray">Contact Number</dt><dd className="font-medium">{org.phone || "—"}</dd></div>
                <div><dt className="text-xs text-slategray">RajCommando Branch</dt><dd className="font-medium">{org.branch_name || "—"}</dd></div>
                <div className="sm:col-span-2"><dt className="text-xs text-slategray">Registered & Billing Address</dt><dd className="font-medium">{org.billing_address || org.registered_address || "—"}</dd></div>
                <div><dt className="text-xs text-slategray">Active Sites / Contracts</dt><dd className="font-semibold text-royal">{orgData.stats.activeSites} Sites · {orgData.stats.activeContracts} Contracts</dd></div>
              </dl>
            )}
          </Card>
        ) : null
      )}

      {tab === "contacts" && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <CardTitle>Organization Contacts</CardTitle>
            {canClient("client.organization.update") && (
              <Button size="sm" onClick={() => setAddingContact((v) => !v)}>Add Contact</Button>
            )}
          </div>
          {addingContact && (
            <form
              className="grid gap-3 rounded-xl border border-navy/10 bg-cloud/50 p-4 sm:grid-cols-3"
              onSubmit={(e) => {
                e.preventDefault();
                addContactMutation.mutate(contactForm);
              }}
            >
              <Input placeholder="Contact Name *" required value={contactForm.name} onChange={(e) => setContactForm((c) => ({ ...c, name: e.target.value }))} />
              <Input placeholder="Designation" value={contactForm.designation} onChange={(e) => setContactForm((c) => ({ ...c, designation: e.target.value }))} />
              <Input type="email" placeholder="Email" value={contactForm.email} onChange={(e) => setContactForm((c) => ({ ...c, email: e.target.value }))} />
              <Input placeholder="Phone" value={contactForm.phone} onChange={(e) => setContactForm((c) => ({ ...c, phone: e.target.value }))} />
              <select
                value={contactForm.site_id}
                onChange={(e) => setContactForm((c) => ({ ...c, site_id: e.target.value }))}
                className="h-10 rounded-lg border border-navy/15 bg-white px-3 text-sm"
              >
                <option value="">Organization-wide</option>
                {(session?.sites ?? []).map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setAddingContact(false)}>Cancel</Button>
                <Button type="submit">Save Contact</Button>
              </div>
            </form>
          )}
          <div className="divide-y divide-navy/10">
            {(contactsData?.contacts ?? []).length === 0 ? (
              <p className="py-6 text-center text-sm text-slategray">No contacts added yet.</p>
            ) : (
              (contactsData?.contacts ?? []).map((ct) => (
                <div key={ct.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-semibold">{ct.name} {ct.designation ? `· ${ct.designation}` : ""}</p>
                    <p className="text-xs text-slategray">{ct.email || "—"} · {ct.phone || "—"} · {ct.site_name || "Organization-wide"}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={ct.status || "active"} />
                    {canClient("client.organization.update") && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={async () => {
                          const nextStatus = ct.status === "archived" ? "active" : "archived";
                          const ok = await confirmAction({
                            title: nextStatus === "archived" ? "Archive Client Contact" : "Restore Client Contact",
                            description: `${nextStatus === "archived" ? "Archive" : "Restore"} contact "${ct.name}"?`,
                            confirmText: nextStatus === "archived" ? "Archive" : "Restore",
                            variant: nextStatus === "archived" ? "warning" : "default",
                          });
                          if (ok) archiveContactMutation.mutate({ id: ct.id, status: nextStatus });
                        }}
                      >
                        {ct.status === "archived" ? "Restore" : "Archive"}
                      </Button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </Card>
      )}

      {tab === "users" && canClient("client.users.manage") && (
        <Card className="space-y-4">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2"><Users className="h-4 w-4" /> Delegated Client Users</CardTitle>
            <Button size="sm" onClick={() => setInvitingUser((v) => !v)} className="gap-1.5">
              <UserPlus className="h-4 w-4" /> Invite Site Manager
            </Button>
          </div>
          {invitingUser && (
            <form
              className="space-y-3 rounded-xl border border-navy/10 bg-cloud/50 p-4"
              onSubmit={(e) => {
                e.preventDefault();
                inviteMutation.mutate(inviteForm);
              }}
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <Input placeholder="Full Name *" required value={inviteForm.fullName} onChange={(e) => setInviteForm((f) => ({ ...f, fullName: e.target.value }))} />
                <Input type="email" placeholder="Work Email *" required value={inviteForm.email} onChange={(e) => setInviteForm((f) => ({ ...f, email: e.target.value }))} />
                <Input placeholder="Phone" value={inviteForm.phone} onChange={(e) => setInviteForm((f) => ({ ...f, phone: e.target.value }))} />
              </div>
              <div>
                <p className="mb-1.5 text-xs font-medium">Assign Authorized Sites</p>
                <div className="flex flex-wrap gap-2">
                  {(session?.sites ?? []).map((s) => {
                    const checked = inviteForm.siteIds.includes(s.id);
                    return (
                      <label key={s.id} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-navy/15 bg-white px-2.5 py-1 text-xs">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) =>
                            setInviteForm((f) => ({
                              ...f,
                              siteIds: e.target.checked ? [...f.siteIds, s.id] : f.siteIds.filter((x) => x !== s.id),
                            }))
                          }
                        />
                        {s.name}
                      </label>
                    );
                  })}
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setInvitingUser(false)}>Cancel</Button>
                <Button type="submit" disabled={inviteMutation.isPending}>Send Invitation</Button>
              </div>
            </form>
          )}
          <div className="divide-y divide-navy/10">
            {(usersData?.users ?? []).map((u) => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-semibold">{u.full_name} <span className="text-xs font-normal text-slategray">({u.email})</span></p>
                  <p className="text-xs text-slategray capitalize">
                    {String(u.role || "").replaceAll("_", " ")} ·{" "}
                    {u.role === "client_org_admin"
                      ? "All organization sites"
                      : (u.assignedSites || []).map((s: any) => s.site_name).join(", ") || "No sites assigned"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={u.is_active ? "active" : "suspended"} />
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => toggleUserMutation.mutate({ id: u.id, isActive: !u.is_active })}
                  >
                    {u.is_active ? "Suspend" : "Reactivate"}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {tab === "manager" && org && (
        <Card className="space-y-4">
          <CardTitle className="flex items-center gap-2"><Shield className="h-4 w-4 text-royal" /> Assigned RajCommando Account Manager</CardTitle>
          <div className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <p className="text-xs text-slategray">Account Manager</p>
              <p className="font-semibold">{org.account_manager_name || "RajCommando Account Desk"}</p>
              {org.account_manager_email && (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slategray"><Mail className="h-3.5 w-3.5" /> {org.account_manager_email}</p>
              )}
              {org.account_manager_phone && (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-slategray"><Phone className="h-3.5 w-3.5" /> {org.account_manager_phone}</p>
              )}
            </div>
            <div>
              <p className="text-xs text-slategray">Assigned Branch & Escalation</p>
              <p className="font-medium">{org.branch_name || "Headquarters"}</p>
              <div className="mt-3">
                <Button size="sm" onClick={() => navigate("/app/client/support")}>
                  Open Support Ticket / Message Manager
                </Button>
              </div>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

export function ClientSettingsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<"profile" | "security" | "notifications" | "appearance" | "privacy">("profile");
  const [pwForm, setPwForm] = useState({ currentPassword: "", newPassword: "" });

  const { data, isLoading } = useQuery({
    queryKey: ["client-settings"],
    queryFn: () => api<{ profile: any; preferences: any }>("/client/settings"),
  });

  const saveSettingsMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/client/settings", { method: "PATCH", json: body }),
    onSuccess: () => {
      toast.success("Settings saved");
      void qc.invalidateQueries({ queryKey: ["client-settings"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const changePwMutation = useMutation({
    mutationFn: (body: Record<string, string>) => api("/auth/change-password", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Password updated");
      setPwForm({ currentPassword: "", newPassword: "" });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (isLoading) return <FormSkeleton fields={4} columns={2} withSubmit={false} />;

  const profile = data?.profile;
  const prefs = data?.preferences;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account Settings"
        description="Manage your profile, password security, notification channels, theme, and privacy."
        breadcrumbs={[{ label: "Client Portal", to: "/app/client/dashboard" }, { label: "Account Settings" }]}
      />

      <div className="flex flex-wrap gap-2 border-b border-navy/10 pb-3">
        {[
          { id: "profile", label: "My Profile" },
          { id: "security", label: "Security" },
          { id: "notifications", label: "Notifications" },
          { id: "appearance", label: "Appearance & Language" },
          { id: "privacy", label: "Privacy" },
        ].map((t) => (
          <Button key={t.id} size="sm" variant={tab === t.id ? "default" : "outline"} onClick={() => setTab(t.id as any)}>
            {t.label}
          </Button>
        ))}
      </div>

      {tab === "profile" && profile && (
        <Card>
          <form
            className="grid gap-4 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              saveSettingsMutation.mutate({
                full_name: fd.get("full_name"),
                phone: fd.get("phone"),
              });
            }}
          >
            <div>
              <label className="mb-1 block text-xs font-medium">Full Name</label>
              <Input name="full_name" defaultValue={profile.full_name} required />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Email</label>
              <Input value={profile.email} readOnly className="bg-slate-50" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Contact Number</label>
              <Input name="phone" defaultValue={profile.phone || ""} />
            </div>
            <div className="col-span-full flex justify-end">
              <Button type="submit" disabled={saveSettingsMutation.isPending}>Save Profile</Button>
            </div>
          </form>
        </Card>
      )}

      {tab === "security" && (
        <Card>
          <CardTitle className="mb-4">Change Password</CardTitle>
          <form
            className="max-w-md space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              changePwMutation.mutate(pwForm);
            }}
          >
            <Input
              type="password"
              placeholder="Current Password *"
              required
              value={pwForm.currentPassword}
              onChange={(e) => setPwForm((f) => ({ ...f, currentPassword: e.target.value }))}
            />
            <Input
              type="password"
              placeholder="New Password (min 8 chars) *"
              minLength={8}
              required
              value={pwForm.newPassword}
              onChange={(e) => setPwForm((f) => ({ ...f, newPassword: e.target.value }))}
            />
            <Button type="submit" disabled={changePwMutation.isPending}>Update Password</Button>
          </form>
        </Card>
      )}

      {tab === "notifications" && prefs && (
        <Card className="space-y-3">
          <CardTitle>Notification Preferences</CardTitle>
          <p className="text-xs text-slategray">Mandatory security & operational alerts always remain enabled for site safety.</p>
          <div className="grid gap-2 sm:grid-cols-2 text-sm">
            {[
              { key: "email", label: "Email Notifications" },
              { key: "sms", label: "SMS Alerts" },
              { key: "whatsapp", label: "WhatsApp Updates" },
              { key: "billing_reminders", label: "Billing & Invoice Reminders" },
              { key: "service_updates", label: "Service & Deployment Updates" },
              { key: "attendance_summaries", label: "Daily Attendance Summaries" },
            ].map((item) => (
              <label key={item.key} className="flex items-center gap-2 rounded-lg border border-navy/10 p-3">
                <input
                  type="checkbox"
                  checked={Boolean(prefs[item.key])}
                  onChange={(e) =>
                    saveSettingsMutation.mutate({
                      preferences: { ...prefs, [item.key]: e.target.checked },
                    })
                  }
                />
                <span>{item.label}</span>
              </label>
            ))}
          </div>
        </Card>
      )}

      {tab === "appearance" && prefs && profile && (
        <Card className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium">Preferred Language</label>
            <select
              value={profile.locale || "en"}
              onChange={(e) => saveSettingsMutation.mutate({ locale: e.target.value })}
              className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Date Format</label>
            <select
              value={prefs.date_format || "dd/MM/yyyy"}
              onChange={(e) => saveSettingsMutation.mutate({ preferences: { ...prefs, date_format: e.target.value } })}
              className="h-10 w-full rounded-lg border border-navy/15 bg-white px-3 text-sm"
            >
              <option value="dd/MM/yyyy">DD/MM/YYYY</option>
              <option value="yyyy-MM-dd">YYYY-MM-DD</option>
            </select>
          </div>
        </Card>
      )}

      {tab === "privacy" && (
        <Card className="space-y-2 text-sm">
          <CardTitle>Data Privacy & Access Scope</CardTitle>
          <p className="text-slategray">
            Your account can access only authorized records belonging to your client organization and assigned sites.
            Confidential employee identity documents, payroll, and internal RajCommando notes are strictly excluded.
          </p>
        </Card>
      )}
    </div>
  );
}
