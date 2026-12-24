import { normalizeCmsImages } from "@sentricore/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Archive, ArrowDown, ArrowUp, ExternalLink, Globe, Pencil, Plus, RotateCcw, Search, Trash2, Upload } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { BlogEditorPanel } from "@/components/admin/BlogEditorPanel";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { confirmAction } from "@/components/ui/confirm-modal";
import { api, getToken } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { calculateReadingStats, sanitizeSafeUrl } from "@/lib/blog-utils";

function parseBodyJson(raw: unknown): Record<string, any> {
  if (!raw) return {};
  if (typeof raw === "object") return normalizeCmsImages(raw as Record<string, unknown>);
  try {
    return normalizeCmsImages(JSON.parse(String(raw)));
  } catch {
    return {};
  }
}

function previewHrefFor(sectionType: string, slug: string): string {
  if (sectionType === "service") return `/services/${slug}`;
  if (sectionType === "industry") return `/industries/${slug}`;
  if (sectionType === "blog") return `/blog/${slug}`;
  if (sectionType === "company_page") {
    if (["about", "why-choose-us", "technology", "training-recruitment", "compliance", "privacy", "terms"].includes(slug)) {
      return `/${slug}`;
    }
  }
  if (sectionType === "faq") return "/faq";
  return "/";
}

export function CmsSectionPage({
  sectionType,
  title,
  description,
}: {
  sectionType: string;
  title: string;
  description: string;
}) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [uploading, setUploading] = useState(false);

  const [form, setForm] = useState({
    slug: "",
    title: "",
    summary: "",
    displayOrder: 0,
    isDemo: false,
    imageUrl: "",
    imageAlt: "",
    primaryCtaLabel: "",
    primaryCtaTo: "",
    body: "",
    extraJson: "{}",
  });
  const [blogMeta, setBlogMeta] = useState({
    category: "Security Services",
    author: "RajCommando Security Services",
    tags: "",
    seoTitle: "",
    metaDescription: "",
    featured: false,
  });
  const [faqMeta, setFaqMeta] = useState({
    category: "General Security Services",
    linkTo: "",
    linkLabel: "",
  });

  const isHistory = sectionType === "history";

  const { data: overviewData } = useQuery({
    queryKey: ["cms-overview"],
    queryFn: () => api<{ counts: Array<{ section_type: string; status: string; count: number }> }>("/cms/admin/overview"),
    enabled: sectionType === "homepage",
  });

  const { data: mediaData } = useQuery({
    queryKey: ["cms-media-picker"],
    queryFn: () => api<{ items: any[] }>("/cms/admin/items?section=media&status=published"),
    enabled: formOpen && sectionType !== "media" && !isHistory,
  });

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["cms-items", sectionType, statusFilter, searchQuery],
    placeholderData: (prev) => prev,
    queryFn: () => {
      if (isHistory) {
        return api<{ items?: any[]; history?: any[] }>("/cms/admin/history");
      }
      const sp = new URLSearchParams({ section: sectionType });
      if (statusFilter !== "all") sp.set("status", statusFilter);
      if (searchQuery.trim()) sp.set("q", searchQuery.trim());
      return api<{ items?: any[]; history?: any[] }>(`/cms/admin/items?${sp.toString()}`);
    },
  });

  const resetForm = () => {
    setForm({
      slug: "",
      title: "",
      summary: "",
      displayOrder: 0,
      isDemo: false,
      imageUrl: "",
      imageAlt: "",
      primaryCtaLabel: "",
      primaryCtaTo: "",
      body: "",
      extraJson: "{}",
    });
    setBlogMeta({
      category: "Security Services",
      author: "RajCommando Security Services",
      tags: "",
      seoTitle: "",
      metaDescription: "",
      featured: false,
    });
    setFaqMeta({
      category: "General Security Services",
      linkTo: "",
      linkLabel: "",
    });
    setEditingId(null);
    setDirty(false);
    setFormOpen(false);
  };

  const startEdit = (item: any) => {
    const bj = parseBodyJson(item.body_json);
    const {
      imageUrl,
      imageAlt,
      coverImage,
      featuredImage,
      primaryCtaLabel,
      primaryCtaTo,
      body,
      category,
      author,
      tags,
      seoTitle,
      metaDescription,
      featured,
      linkTo,
      linkLabel,
      ...rest
    } = bj;
    setEditingId(item.id);
    setForm({
      slug: item.slug || "",
      title: item.title || "",
      summary: item.summary || "",
      displayOrder: Number(item.display_order || 0),
      isDemo: Boolean(item.is_demo),
      imageUrl: String(imageUrl || coverImage || featuredImage || bj.url || ""),
      imageAlt: String(imageAlt || bj.alt || ""),
      primaryCtaLabel: String(primaryCtaLabel || ""),
      primaryCtaTo: String(primaryCtaTo || ""),
      body: String(body || ""),
      extraJson: JSON.stringify(rest, null, 2),
    });
    setBlogMeta({
      category: String(category || "Security Services"),
      author: String(author || "RajCommando Security Services"),
      tags: Array.isArray(tags) ? tags.join(", ") : String(tags || ""),
      seoTitle: String(seoTitle || ""),
      metaDescription: String(metaDescription || ""),
      featured: Boolean(featured),
    });
    setFaqMeta({
      category: String(category || "General Security Services"),
      linkTo: String(linkTo || ""),
      linkLabel: String(linkLabel || ""),
    });
    setDirty(false);
    setFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      let parsedExtra: Record<string, unknown> = {};
      if (form.extraJson.trim()) {
        try {
          parsedExtra = JSON.parse(form.extraJson);
        } catch {
          throw new Error("Additional structured JSON must be valid JSON");
        }
      }
      const blogFields =
        sectionType === "blog"
          ? {
              ...(blogMeta.category.trim() ? { category: blogMeta.category.trim() } : {}),
              ...(blogMeta.author.trim() ? { author: blogMeta.author.trim() } : {}),
              ...(blogMeta.tags.trim()
                ? {
                    tags: blogMeta.tags
                      .split(",")
                      .map((t) => t.trim())
                      .filter(Boolean),
                  }
                : {}),
              ...(blogMeta.seoTitle.trim() ? { seoTitle: blogMeta.seoTitle.trim() } : {}),
              ...(blogMeta.metaDescription.trim()
                ? { metaDescription: blogMeta.metaDescription.trim() }
                : {}),
              featured: blogMeta.featured,
              ...(form.body.trim() ? { readingTime: calculateReadingStats(form.body).label } : {}),
            }
          : {};

      const faqFields =
        sectionType === "faq"
          ? {
              ...(faqMeta.category.trim() ? { category: faqMeta.category.trim() } : {}),
              ...(faqMeta.linkTo.trim() ? { linkTo: faqMeta.linkTo.trim() } : {}),
              ...(faqMeta.linkLabel.trim() ? { linkLabel: faqMeta.linkLabel.trim() } : {}),
            }
          : {};

      const bodyJson: Record<string, unknown> = {
        ...parsedExtra,
        ...blogFields,
        ...faqFields,
        ...(form.imageUrl.trim() ? { imageUrl: form.imageUrl.trim() } : {}),
        ...(form.imageAlt.trim() ? { imageAlt: form.imageAlt.trim() } : {}),
        ...(form.primaryCtaLabel.trim() ? { primaryCtaLabel: form.primaryCtaLabel.trim() } : {}),
        ...(form.primaryCtaTo.trim() ? { primaryCtaTo: form.primaryCtaTo.trim() } : {}),
        ...(form.body.trim() ? { body: form.body.trim() } : {}),
      };

      if (editingId) {
        return api(`/cms/admin/items/${editingId}`, {
          method: "PUT",
          json: {
            title: form.title,
            summary: form.summary,
            displayOrder: Number(form.displayOrder) || 0,
            isDemo: form.isDemo,
            bodyJson,
          },
        });
      }
      return api("/cms/admin/items", {
        method: "POST",
        json: {
          sectionType,
          slug: form.slug,
          title: form.title,
          summary: form.summary,
          displayOrder: Number(form.displayOrder) || 0,
          isDemo: form.isDemo,
          bodyJson,
        },
      });
    },
    onSuccess: () => {
      toast.success(editingId ? "CMS entry updated" : "CMS draft saved");
      resetForm();
      void qc.invalidateQueries({ queryKey: ["cms-items", sectionType] });
      void qc.invalidateQueries({ queryKey: ["cms-overview"] });
      void qc.invalidateQueries({ queryKey: ["public-website"] });
      void qc.invalidateQueries({ queryKey: ["public-branding"] });
      void qc.invalidateQueries({ queryKey: ["public-live"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "publish" | "unpublish" | "archive" | "restore" }) =>
      api(`/cms/admin/items/${id}/${action}`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Status updated");
      void qc.invalidateQueries({ queryKey: ["cms-items", sectionType] });
      void qc.invalidateQueries({ queryKey: ["cms-overview"] });
      void qc.invalidateQueries({ queryKey: ["public-website"] });
      void qc.invalidateQueries({ queryKey: ["public-branding"] });
      void qc.invalidateQueries({ queryKey: ["public-live"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api(`/cms/admin/items/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Entry deleted");
      void qc.invalidateQueries({ queryKey: ["cms-items", sectionType] });
      void qc.invalidateQueries({ queryKey: ["public-website"] });
      void qc.invalidateQueries({ queryKey: ["public-branding"] });
      void qc.invalidateQueries({ queryKey: ["public-live"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const reorderMutation = useMutation({
    mutationFn: (items: Array<{ id: string; displayOrder: number }>) =>
      api("/cms/admin/items/reorder", { method: "POST", json: { items } }),
    onSuccess: () => {
      toast.success("Display order updated");
      void qc.invalidateQueries({ queryKey: ["cms-items", sectionType] });
      void qc.invalidateQueries({ queryKey: ["public-website"] });
      void qc.invalidateQueries({ queryKey: ["public-live"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const handleMediaUpload = async (file: File | null, altText: string, category: string) => {
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("alt", altText || file.name);
      fd.append("category", category || "general");
      const token = getToken();
      const res = await fetch("/api/cms/admin/media/upload", {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Upload failed");
      toast.success("Public media uploaded");
      void qc.invalidateQueries({ queryKey: ["cms-media-picker"] });
      void qc.invalidateQueries({ queryKey: ["cms-items", sectionType] });
    } catch (e: any) {
      toast.error(e?.message || "Media upload failed");
    } finally {
      setUploading(false);
    }
  };

  const itemsList = (data as any)?.items || [];

  const moveItem = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= itemsList.length) return;
    const swapped = [...itemsList];
    const tmp = swapped[idx];
    swapped[idx] = swapped[target];
    swapped[target] = tmp;
    reorderMutation.mutate(swapped.map((item, order) => ({ id: item.id, displayOrder: order + 1 })));
  };

  const historyColumns: ColumnDef<any>[] = [
    { accessorKey: "action", header: "Action", cell: ({ row }) => <span className="font-medium capitalize">{String(row.original.action || "").replaceAll("_", " ")}</span> },
    { accessorKey: "entity_id", header: "Entity ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.entity_id}</span> },
    { accessorKey: "created_at", header: "Timestamp", cell: ({ row }) => new Date(row.original.created_at).toLocaleString() },
  ];

  const columns: ColumnDef<any>[] = [
    {
      accessorKey: "display_order",
      header: "Order",
      cell: ({ row }) => {
        const idx = itemsList.findIndex((i: any) => i.id === row.original.id);
        return (
          <div className="flex items-center gap-1">
            <span className="w-6 text-xs font-mono text-slategray">{row.original.display_order ?? 0}</span>
            {can("cms", "edit") && (
              <>
                <button type="button" onClick={() => moveItem(idx, -1)} disabled={idx <= 0} aria-label="Move up" className="rounded p-1 hover:bg-slate-100 disabled:opacity-30">
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button type="button" onClick={() => moveItem(idx, 1)} disabled={idx >= itemsList.length - 1} aria-label="Move down" className="rounded p-1 hover:bg-slate-100 disabled:opacity-30">
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
              </>
            )}
          </div>
        );
      },
    },
    { accessorKey: "slug", header: "Slug", cell: ({ row }) => <span className="font-mono text-xs">{row.original.slug}</span> },
    {
      accessorKey: "title",
      header: "Title / Preview",
      cell: ({ row }) => {
        const bj = parseBodyJson(row.original.body_json);
        const img = bj.url || bj.imageUrl;
        return (
          <div className="flex items-center gap-2.5">
            {img && <img src={img} alt="" className="h-9 w-12 rounded border border-slate-200 bg-white object-contain" />}
            <div>
              <p className="font-medium text-navy">{row.original.title}</p>
              {row.original.summary && <p className="max-w-xs truncate text-xs text-slategray">{row.original.summary}</p>}
            </div>
          </div>
        );
      },
    },
    { accessorKey: "version_number", header: "Ver.", cell: ({ row }) => `v${row.original.version_number}` },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Actions",
      cell: ({ row }) => {
        const item = row.original;
        return (
          <div className="flex flex-wrap items-center gap-1.5">
            {can("cms", "edit") && (
              <Button size="sm" variant="outline" onClick={() => startEdit(item)}>
                <Pencil className="mr-1 h-3.5 w-3.5" />
                Edit
              </Button>
            )}
            {can("cms", "publish") && item.status !== "archived" && (
              <Button
                size="sm"
                variant={item.status === "published" ? "outline" : "default"}
                onClick={() => actionMutation.mutate({ id: item.id, action: item.status === "published" ? "unpublish" : "publish" })}
              >
                <Globe className="mr-1 h-3.5 w-3.5" />
                {item.status === "published" ? "Unpublish" : "Publish"}
              </Button>
            )}
            {item.status === "published" && (
              <Link
                to={previewHrefFor(sectionType, item.slug)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1 rounded border border-slate-200 px-2 text-xs text-navy hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            )}
            {can("cms", "edit") && item.status !== "archived" && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const ok = await confirmAction({
                    title: "Archive Content",
                    description: `Archive "${item.title}"? You can restore it later from the archived list.`,
                    confirmText: "Archive",
                    variant: "warning",
                  });
                  if (ok) {
                    actionMutation.mutate({ id: item.id, action: "archive" });
                  }
                }}
              >
                <Archive className="h-3.5 w-3.5 text-slate-600" />
              </Button>
            )}
            {can("cms", "edit") && item.status === "archived" && (
              <Button size="sm" variant="outline" onClick={() => actionMutation.mutate({ id: item.id, action: "restore" })}>
                <RotateCcw className="mr-1 h-3.5 w-3.5" />
                Restore
              </Button>
            )}
            {can("cms", "archive") && item.status !== "published" && (
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const ok = await confirmAction({
                    title: "Delete Content Permanently",
                    description: `Permanently delete "${item.title}"? This action cannot be undone.`,
                    confirmText: "Delete Permanently",
                    variant: "danger",
                  });
                  if (ok) {
                    deleteMutation.mutate(item.id);
                  }
                }}
              >
                <Trash2 className="h-3.5 w-3.5 text-red-600" />
              </Button>
            )}
          </div>
        );
      },
    },
  ];

  const publishedTotal = (overviewData?.counts || []).filter((c) => c.status === "published").reduce((s, c) => s + Number(c.count), 0);
  const draftTotal = (overviewData?.counts || []).filter((c) => c.status === "draft").reduce((s, c) => s + Number(c.count), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        breadcrumbs={[{ label: "Website CMS", to: "/app/admin/cms" }, { label: title }]}
        actions={
          !isHistory && can("cms", "create") ? (
            <div className="flex flex-wrap gap-2">
              {sectionType === "media" && (
                <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-md bg-royal px-3 text-xs font-semibold text-white hover:bg-royal/90">
                  <Upload className="h-4 w-4" />
                  {uploading ? "Uploading..." : "Upload Image"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    disabled={uploading}
                    onChange={(e) => handleMediaUpload(e.target.files?.[0] || null, e.target.files?.[0]?.name || "", "general")}
                  />
                </label>
              )}
              <Button
                onClick={() => {
                  if (formOpen) resetForm();
                  else setFormOpen(true);
                }}
                className="gap-1.5"
              >
                <Plus className="h-4 w-4" /> {formOpen ? "Close Editor" : "Add Entry"}
              </Button>
            </div>
          ) : null
        }
      />

      {sectionType === "homepage" && overviewData && (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
          <Card>
            <p className="text-xs text-slategray">Published CMS Records</p>
            <p className="mt-1 text-2xl font-bold text-navy">{publishedTotal}</p>
          </Card>
          <Card>
            <p className="text-xs text-slategray">Draft Records</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">{draftTotal}</p>
          </Card>
          <Card className="flex items-center justify-between">
            <div>
              <p className="text-xs text-slategray">Job Openings</p>
              <Link to="/app/admin/recruitment" className="text-sm font-semibold text-royal hover:underline">
                Manage in Recruitment →
              </Link>
            </div>
          </Card>
          <Card className="flex items-center justify-between">
            <div>
              <p className="text-xs text-slategray">Enquiries &amp; Leads</p>
              <Link to="/app/admin/crm/leads" className="text-sm font-semibold text-royal hover:underline">
                Manage in Sales &amp; CRM →
              </Link>
            </div>
          </Card>
        </div>
      )}

      {!isHistory && (
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Search title, slug or summary..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-md border border-navy/15 bg-white px-3 text-sm"
          >
            <option value="all">All Statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select>
        </div>
      )}

      {formOpen && !isHistory && (
        <Card className="space-y-4 border-royal/30">
          <h3 className="font-semibold text-navy">{editingId ? "Edit CMS Entry" : "Create CMS Draft"}</h3>
          <form
            className="grid gap-3 md:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
          >
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Slug *</label>
              <Input
                required
                disabled={Boolean(editingId)}
                placeholder="e.g. corporate-office-security"
                value={form.slug}
                onChange={(e) => {
                  setDirty(true);
                  setForm({ ...form, slug: e.target.value });
                }}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Title / Heading *</label>
              <Input
                required
                placeholder="Title"
                value={form.title}
                onChange={(e) => {
                  setDirty(true);
                  setForm({ ...form, title: e.target.value });
                }}
              />
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-navy">Summary / Subtitle</label>
              <Textarea
                rows={2}
                placeholder="Short description or summary"
                value={form.summary}
                onChange={(e) => {
                  setDirty(true);
                  setForm({ ...form, summary: e.target.value });
                }}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">
                {sectionType === "blog" ? "Featured Cover Image URL" : "Image URL"}
              </label>
              <Input
                placeholder="/api/public/media/... or /images/rajcommando/... or https://..."
                value={form.imageUrl}
                onChange={(e) => {
                  setDirty(true);
                  setForm({ ...form, imageUrl: e.target.value });
                }}
              />
              {(mediaData?.items?.length ?? 0) > 0 && (
                <select
                  aria-label="Pick from Media Library"
                  className="mt-1.5 h-9 w-full rounded border border-navy/15 bg-white px-2 text-xs"
                  value=""
                  onChange={(e) => {
                    const picked = mediaData?.items.find((m) => m.id === e.target.value);
                    if (picked) {
                      const bj = parseBodyJson(picked.body_json);
                      setDirty(true);
                      setForm({ ...form, imageUrl: bj.url || "", imageAlt: bj.alt || picked.title || "" });
                    }
                  }}
                >
                  <option value="">Select image from Media Library...</option>
                  {mediaData?.items.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title} ({m.slug})
                    </option>
                  ))}
                </select>
              )}
              {sanitizeSafeUrl(form.imageUrl, "image") && (
                <div className="mt-2 overflow-hidden rounded border border-navy/15 bg-slate-50">
                  <img
                    src={sanitizeSafeUrl(form.imageUrl, "image") || ""}
                    alt={form.imageAlt || "Selected image preview"}
                    className="aspect-[16/9] h-auto w-full bg-[#F5F4F0] object-contain object-center"
                  />
                </div>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Image Alt Text</label>
              <Input
                placeholder="Descriptive image alt text"
                value={form.imageAlt}
                onChange={(e) => {
                  setDirty(true);
                  setForm({ ...form, imageAlt: e.target.value });
                }}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Primary CTA Label</label>
              <Input
                placeholder="e.g. Request a Quote"
                value={form.primaryCtaLabel}
                onChange={(e) => {
                  setDirty(true);
                  setForm({ ...form, primaryCtaLabel: e.target.value });
                }}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Primary CTA Destination</label>
              <Input
                placeholder="e.g. /request-deployment"
                value={form.primaryCtaTo}
                onChange={(e) => {
                  setDirty(true);
                  setForm({ ...form, primaryCtaTo: e.target.value });
                }}
              />
            </div>
            {sectionType === "blog" ? (
              <BlogEditorPanel
                title={form.title}
                excerpt={form.summary}
                imageUrl={form.imageUrl}
                imageAlt={form.imageAlt}
                body={form.body}
                meta={blogMeta}
                mediaOptions={(mediaData?.items || []).map((m) => {
                  const bj = parseBodyJson(m.body_json);
                  return {
                    id: m.id,
                    slug: m.slug,
                    title: m.title,
                    url: String(bj.url || ""),
                    alt: String(bj.alt || m.title || ""),
                  };
                })}
                onBodyChange={(nextBody) => {
                  setDirty(true);
                  setForm((prev) => ({ ...prev, body: nextBody }));
                }}
                onMetaChange={(nextMeta) => {
                  setDirty(true);
                  setBlogMeta(nextMeta);
                }}
              />
            ) : (
              <div className="md:col-span-2">
                {sectionType === "faq" && (
                  <div className="mb-3 grid gap-3 rounded-lg border border-navy/10 bg-cloud p-3 md:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-navy">FAQ Category</label>
                      <Input
                        placeholder="e.g. General Security Services"
                        value={faqMeta.category}
                        onChange={(e) => {
                          setDirty(true);
                          setFaqMeta({ ...faqMeta, category: e.target.value });
                        }}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-navy">Related Link Path (Optional)</label>
                      <Input
                        placeholder="e.g. /services or /contact"
                        value={faqMeta.linkTo}
                        onChange={(e) => {
                          setDirty(true);
                          setFaqMeta({ ...faqMeta, linkTo: e.target.value });
                        }}
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-navy">Related Link Label (Optional)</label>
                      <Input
                        placeholder="e.g. Explore all services"
                        value={faqMeta.linkLabel}
                        onChange={(e) => {
                          setDirty(true);
                          setFaqMeta({ ...faqMeta, linkLabel: e.target.value });
                        }}
                      />
                    </div>
                  </div>
                )}
                <label className="mb-1 block text-xs font-semibold text-navy">Detailed Body Content</label>
                <Textarea
                  rows={4}
                  placeholder="Article body, page content, or detailed description"
                  value={form.body}
                  onChange={(e) => {
                    setDirty(true);
                    setForm({ ...form, body: e.target.value });
                  }}
                />
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-semibold text-navy">Display Order</label>
              <Input
                type="number"
                value={form.displayOrder}
                onChange={(e) => {
                  setDirty(true);
                  setForm({ ...form, displayOrder: Number(e.target.value) });
                }}
              />
            </div>
            <div className="flex items-center pt-5">
              <label className="flex items-center gap-2 text-xs text-slategray">
                <input
                  type="checkbox"
                  checked={form.isDemo}
                  onChange={(e) => {
                    setDirty(true);
                    setForm({ ...form, isDemo: e.target.checked });
                  }}
                />
                Mark as Demonstration Content
              </label>
            </div>
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-semibold text-navy">Structured Metadata (JSON)</label>
              <Textarea
                rows={3}
                className="font-mono text-xs"
                value={form.extraJson}
                onChange={(e) => {
                  setDirty(true);
                  setForm({ ...form, extraJson: e.target.value });
                }}
              />
            </div>
            <div className="col-span-full flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={async () => {
                  if (!dirty) {
                    resetForm();
                    return;
                  }
                  const ok = await confirmAction({
                    title: "Discard Unsaved Changes",
                    description: "Discard unsaved edits to this CMS entry?",
                    confirmText: "Discard Changes",
                    variant: "warning",
                  });
                  if (ok) resetForm();
                }}
              >
                Cancel
              </Button>
              <Button type="submit" isLoading={saveMutation.isPending} loadingText="Saving...">
                {editingId ? "Save Changes" : "Save Draft"}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {isHistory ? (
        <DataTable
          data={(data as any)?.history ?? []}
          columns={historyColumns}
          loading={isLoading}
          fetching={isFetching}
          error={error ? (error as Error).message : null}
          onRetry={() => void refetch()}
        />
      ) : (
        <DataTable
          data={itemsList}
          columns={columns}
          loading={isLoading}
          fetching={isFetching}
          error={error ? (error as Error).message : null}
          onRetry={() => void refetch()}
        />
      )}
    </div>
  );
}
