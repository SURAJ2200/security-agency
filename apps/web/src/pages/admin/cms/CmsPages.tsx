import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Globe, Plus } from "lucide-react";
import { useState } from "react";
import { DataTable } from "@/components/admin/DataTable";
import { PageHeader } from "@/components/admin/PageHeader";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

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
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["cms-items", sectionType],
    queryFn: () => api<{ items: any[] }>(`/cms/admin/items?section=${sectionType}`),
  });

  const saveMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/cms/admin/items", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("CMS draft saved (XSS sanitized)");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["cms-items", sectionType] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const publishMutation = useMutation({
    mutationFn: ({ id, publish }: { id: string; publish: boolean }) =>
      api(`/cms/admin/items/${id}/${publish ? "publish" : "unpublish"}`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Publication status updated");
      void qc.invalidateQueries({ queryKey: ["cms-items", sectionType] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "slug", header: "Slug", cell: ({ row }) => <span className="font-mono text-xs">{row.original.slug}</span> },
    { accessorKey: "title", header: "Title" },
    { accessorKey: "version_number", header: "Ver.", cell: ({ row }) => `v${row.original.version_number}` },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Publish",
      cell: ({ row }) =>
        can("cms", "publish") ? (
          <Button
            size="sm"
            variant={row.original.status === "published" ? "outline" : "default"}
            onClick={() => publishMutation.mutate({ id: row.original.id, publish: row.original.status !== "published" })}
          >
            <Globe className="mr-1 h-3.5 w-3.5" />
            {row.original.status === "published" ? "Unpublish" : "Publish"}
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        breadcrumbs={[{ label: "Website CMS", to: "/app/admin/cms" }, { label: title }]}
        actions={
          can("cms", "create") ? (
            <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Add / Update Entry</Button>
          ) : null
        }
      />

      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              saveMutation.mutate({
                sectionType,
                slug: fd.get("slug"),
                title: fd.get("title"),
                summary: fd.get("summary") || undefined,
                isDemo: fd.get("isDemo") === "on",
              });
            }}
          >
            <Input name="slug" placeholder="URL Slug (e.g. manned-guarding) *" required />
            <Input name="title" placeholder="Title *" required />
            <Input name="summary" placeholder="Summary / Content" />
            <label className="col-span-full flex items-center gap-2 text-xs text-slategray">
              <input type="checkbox" name="isDemo" /> Mark as Demonstration Content
            </label>
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save Draft</Button>
            </div>
          </form>
        </Card>
      )}

      <DataTable data={data?.items ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
