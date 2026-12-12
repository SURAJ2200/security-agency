import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Plus, RotateCcw } from "lucide-react";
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

export function InventoryItemsPage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["inv-items"], queryFn: () => api<{ items: any[] }>("/inventory/admin/items") });
  const createMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/inventory/admin/items", { method: "POST", json: body }),
    onSuccess: () => { toast.success("Item added"); setOpen(false); void qc.invalidateQueries({ queryKey: ["inv-items"] }); },
    onError: (err: Error) => toast.error(err.message),
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "sku", header: "SKU", cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku}</span> },
    { accessorKey: "name", header: "Item Name" },
    { accessorKey: "category", header: "Category" },
    { accessorKey: "quantity", header: "In Stock" },
    { accessorKey: "reorder_level", header: "Reorder Level" },
    {
      id: "status",
      header: "Stock Health",
      cell: ({ row }) => <StatusBadge status={row.original.quantity <= row.original.reorder_level ? "warning" : "active"} label={row.original.quantity <= row.original.reorder_level ? "Low Stock" : "Healthy"} />,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Inventory Items"
        description="Uniforms, footwear, ID cards, radios and operational equipment."
        breadcrumbs={[{ label: "Inventory" }, { label: "Items" }]}
        actions={can("inventory", "create") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Add Item</Button> : null}
      />
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-4"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              createMutation.mutate({ sku: fd.get("sku"), name: fd.get("name"), category: fd.get("category"), quantity: Number(fd.get("quantity") || 0) });
            }}
          >
            <Input name="sku" placeholder="SKU (e.g. UNI-L) *" required />
            <Input name="name" placeholder="Item Name *" required />
            <Input name="category" placeholder="Category (Uniform/Gear) *" required />
            <Input name="quantity" type="number" min={0} defaultValue={10} placeholder="Initial Qty" />
            <div className="col-span-full flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Save</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.items ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function StockMovementsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["inv-movements"], queryFn: () => api<{ movements: any[] }>("/inventory/admin/movements") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "created_at", header: "Date", cell: ({ row }) => new Date(row.original.created_at).toLocaleString() },
    { accessorKey: "sku", header: "SKU", cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku}</span> },
    { accessorKey: "item_name", header: "Item" },
    { accessorKey: "movement_type", header: "Type", cell: ({ row }) => <StatusBadge status="info" label={row.original.movement_type} /> },
    { accessorKey: "quantity_delta", header: "Qty Delta" },
    { accessorKey: "employee_name", header: "Employee", cell: ({ row }) => row.original.employee_name || "—" },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Stock Movements" description="Immutable stock ledger across receipts, issuances and returns." breadcrumbs={[{ label: "Inventory", to: "/app/admin/inventory" }, { label: "Stock Movements" }]} />
      <DataTable data={data?.movements ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function EquipmentIssuancePage() {
  const { can } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);

  const { data, isLoading, error } = useQuery({ queryKey: ["inv-issuances"], queryFn: () => api<{ issuances: any[] }>("/inventory/admin/issuances") });
  const { data: itemsData } = useQuery({ enabled: open, queryKey: ["inv-items"], queryFn: () => api<{ items: any[] }>("/inventory/admin/items") });
  const { data: empData } = useQuery({ enabled: open, queryKey: ["admin-employees", "active"], queryFn: () => api<{ employees: any[] }>("/employees/admin?status=active") });

  const issueMutation = useMutation({
    mutationFn: (body: Record<string, unknown>) => api("/inventory/admin/issuances", { method: "POST", json: body }),
    onSuccess: () => {
      toast.success("Equipment issued transactionally");
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ["inv-issuances"] });
      void qc.invalidateQueries({ queryKey: ["inv-items"] });
      void qc.invalidateQueries({ queryKey: ["inv-movements"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const returnMutation = useMutation({
    mutationFn: (id: string) => api(`/inventory/admin/issuances/${id}/return`, { method: "POST" }),
    onSuccess: () => {
      toast.success("Equipment returned to stock");
      void qc.invalidateQueries({ queryKey: ["inv-issuances"] });
      void qc.invalidateQueries({ queryKey: ["inv-items"] });
    },
  });

  const columns: ColumnDef<any>[] = [
    { accessorKey: "employee_code", header: "Emp ID", cell: ({ row }) => <span className="font-mono text-xs">{row.original.employee_code}</span> },
    { accessorKey: "full_name", header: "Employee" },
    { accessorKey: "item_name", header: "Item" },
    { accessorKey: "assigned_at", header: "Issued Date", cell: ({ row }) => new Date(row.original.assigned_at).toLocaleDateString() },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      id: "actions",
      header: "Action",
      cell: ({ row }) =>
        row.original.status === "issued" && can("inventory", "edit") ? (
          <Button size="sm" variant="outline" onClick={() => returnMutation.mutate(row.original.id)} className="gap-1">
            <RotateCcw className="h-3.5 w-3.5" /> Return
          </Button>
        ) : null,
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Equipment Issuance"
        description="Issue uniforms and gear to employees with automatic stock deduction."
        breadcrumbs={[{ label: "Inventory", to: "/app/admin/inventory" }, { label: "Issuance" }]}
        actions={can("inventory", "assign") ? <Button onClick={() => setOpen((v) => !v)} className="gap-1.5"><Plus className="h-4 w-4" /> Issue Equipment</Button> : null}
      />
      {open && (
        <Card>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              issueMutation.mutate({ inventoryItemId: fd.get("inventoryItemId"), employeeId: fd.get("employeeId") });
            }}
          >
            <select name="employeeId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Employee *</option>
              {(empData?.employees ?? []).map((e) => <option key={e.id} value={e.id}>{e.employee_code} — {e.full_name}</option>)}
            </select>
            <select name="inventoryItemId" className="h-10 rounded-lg border border-navy/15 px-3 text-sm" required>
              <option value="">Select Item *</option>
              {(itemsData?.items ?? []).map((i) => <option key={i.id} value={i.id}>{i.name} (Stock: {i.quantity})</option>)}
            </select>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit">Issue</Button>
            </div>
          </form>
        </Card>
      )}
      <DataTable data={data?.issuances ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}

export function ReturnsPage() {
  return <EquipmentIssuancePage />;
}

export function StockAlertsPage() {
  const { data, isLoading, error } = useQuery({ queryKey: ["inv-alerts"], queryFn: () => api<{ lowStock: any[] }>("/inventory/admin/alerts") });
  const columns: ColumnDef<any>[] = [
    { accessorKey: "sku", header: "SKU", cell: ({ row }) => <span className="font-mono text-xs">{row.original.sku}</span> },
    { accessorKey: "name", header: "Item" },
    { accessorKey: "quantity", header: "Current Stock" },
    { accessorKey: "reorder_level", header: "Reorder Level" },
    { id: "alert", header: "Alert", cell: () => <StatusBadge status="warning" label="Reorder Needed" /> },
  ];
  return (
    <div className="space-y-6">
      <PageHeader title="Stock Alerts" description="Items at or below reorder threshold." breadcrumbs={[{ label: "Inventory", to: "/app/admin/inventory" }, { label: "Stock Alerts" }]} />
      <DataTable data={data?.lowStock ?? []} columns={columns} loading={isLoading} error={error ? (error as Error).message : null} />
    </div>
  );
}
