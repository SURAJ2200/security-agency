import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import { ArrowUpDown, Columns3, Download, FileText, Search } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableSkeleton, UpdatingIndicator } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { downloadTablePdf } from "@/lib/tablePdf";

export function DataTable<T extends object>({
  data,
  columns,
  loading = false,
  fetching = false,
  error = null,
  onRetry,
  searchPlaceholder = "Search records...",
  emptyMessage = "No records found.",
  exportFilename,
  reportTitle,
  reportFilters,
  toolbarExtra,
}: {
  data: T[];
  columns: ColumnDef<T, any>[];
  loading?: boolean;
  fetching?: boolean;
  error?: string | null;
  onRetry?: () => void;
  searchPlaceholder?: string;
  emptyMessage?: string;
  exportFilename?: string;
  reportTitle?: string;
  reportFilters?: string;
  toolbarExtra?: React.ReactNode;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [showCols, setShowCols] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter, columnVisibility },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 10 } },
  });

  const formatCellExport = (val: unknown) => {
    if (val === null || val === undefined) return "";
    if (typeof val === "object") {
      try {
        return JSON.stringify(val);
      } catch {
        return String(val);
      }
    }
    return String(val);
  };

  const handleExportCsv = () => {
    const visibleCols = table.getVisibleLeafColumns().filter((c) => c.id !== "actions");
    const headers = visibleCols.map((c) =>
      typeof c.columnDef.header === "string" ? c.columnDef.header : c.id,
    );
    const rows = table.getFilteredRowModel().rows.map((row) =>
      visibleCols
        .map((col) => {
          const str = formatCellExport(row.getValue(col.id));
          return `"${str.replaceAll('"', '""')}"`;
        })
        .join(","),
    );
    const csv = [headers.join(","), ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportFilename || "export.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportPdf = () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      const visibleCols = table.getVisibleLeafColumns().filter((c) => c.id !== "actions");
      const headers = visibleCols.map((c) =>
        typeof c.columnDef.header === "string" ? c.columnDef.header : c.id,
      );
      const filteredRows = table.getFilteredRowModel().rows;
      const rows = filteredRows.map((row) =>
        visibleCols.map((col) => formatCellExport(row.getValue(col.id))),
      );
      const inferredTitle =
        reportTitle ||
        (exportFilename || "Operational Report")
          .replace(/^(sentricore|rajcommando)-/i, "")
          .replace(/\.csv$/i, "")
          .replace(/[-_]+/g, " ")
          .replace(/\b\w/g, (m) => m.toUpperCase());
      const filtersText = [
        reportFilters,
        globalFilter.trim() ? `Search: "${globalFilter.trim()}"` : null,
        `Matching rows: ${filteredRows.length}`,
      ]
        .filter(Boolean)
        .join(" | ");
      const saved = downloadTablePdf({
        title: inferredTitle,
        filtersSummary: filtersText,
        headers,
        rows,
        filename: exportFilename || "rajcommando-report.pdf",
      });
      toast.success("PDF downloaded", saved);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate PDF");
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-3.5 h-4 w-4 text-[#6B7280]" />
          <Input
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder={searchPlaceholder}
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <UpdatingIndicator active={Boolean(fetching && !loading)} label="Refreshing..." />
          {toolbarExtra}
          <div className="relative">
            <Button variant="outline" size="sm" onClick={() => setShowCols((v) => !v)} className="gap-1.5">
              <Columns3 className="h-4 w-4" /> Columns
            </Button>
            {showCols && (
              <div className="absolute left-0 z-30 mt-1 w-48 max-w-[calc(100vw-2rem)] rounded-lg border border-[#E2E5E9] bg-white p-2 shadow-lg sm:left-auto sm:right-0">
                {table
                  .getAllLeafColumns()
                  .filter((col) => col.getCanHide())
                  .map((col) => (
                    <label key={col.id} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-navy/5">
                      <input
                        type="checkbox"
                        checked={col.getIsVisible()}
                        onChange={col.getToggleVisibilityHandler()}
                      />
                      <span>{typeof col.columnDef.header === "string" ? col.columnDef.header : col.id}</span>
                    </label>
                  ))}
              </div>
            )}
          </div>
          {exportFilename && (
            <>
              <Button variant="outline" size="sm" onClick={handleExportCsv} className="gap-1.5">
                <Download className="h-4 w-4" /> Download CSV
              </Button>
              <Button
                variant="outline"
                size="sm"
                isLoading={exportingPdf}
                loadingText="PDF..."
                onClick={handleExportPdf}
                className="gap-1.5"
              >
                <FileText className="h-4 w-4" /> Download PDF
              </Button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span>{error}</span>
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              Retry
            </Button>
          )}
        </div>
      )}

      <div aria-busy={loading || fetching ? "true" : undefined} className="premium-scroll max-h-[calc(100dvh-300px)] overflow-auto rounded-xl border border-navy/10 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 bg-cloud/70 text-xs uppercase tracking-wider text-slategray">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => (
                  <th key={header.id} className="sticky top-0 z-10 bg-cloud px-3 py-3 font-semibold">
                    {header.isPlaceholder ? null : header.column.getCanSort() ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 hover:text-navy"
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        <ArrowUpDown className="h-3 w-3" />
                      </button>
                    ) : (
                      flexRender(header.column.columnDef.header, header.getContext())
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-navy/10">
            {loading && data.length === 0 ? (
              <TableSkeleton showHeader={false} columns={Math.max(columns.length, 4)} rows={5} />
            ) : table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-sm text-slategray">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="hover:bg-cloud/50">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-3 py-3 align-middle">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slategray">
        <span>
          Page {table.getState().pagination.pageIndex + 1} of {Math.max(1, table.getPageCount())} ·{" "}
          {table.getFilteredRowModel().rows.length} records
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
