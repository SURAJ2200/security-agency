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
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableSkeleton, UpdatingIndicator } from "@/components/ui/skeleton";
import { toast } from "@/components/ui/toast";
import { downloadTablePdf } from "@/lib/tablePdf";

export interface ServerPaginationConfig {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
}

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
  defaultPageSize = 25,
  serverPagination,
  onSearchChange,
  onClearFilters,
  onExportAll,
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
  defaultPageSize?: number;
  serverPagination?: ServerPaginationConfig;
  onSearchChange?: (search: string) => void;
  onClearFilters?: () => void;
  onExportAll?: () => Promise<T[]>;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [globalFilter, setGlobalFilter] = useState("");
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [showCols, setShowCols] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  useEffect(() => {
    if (!onSearchChange) return;
    const timer = window.setTimeout(() => {
      onSearchChange(globalFilter);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [globalFilter, onSearchChange]);

  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter: onSearchChange ? "" : globalFilter, columnVisibility },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    manualPagination: Boolean(serverPagination),
    pageCount: serverPagination ? serverPagination.totalPages : undefined,
    initialState: { pagination: { pageSize: serverPagination?.pageSize ?? defaultPageSize } },
  });

  useEffect(() => {
    if (serverPagination?.pageSize && table.getState().pagination.pageSize !== serverPagination.pageSize) {
      table.setPageSize(serverPagination.pageSize);
    }
  }, [serverPagination?.pageSize, table]);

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

  const handleExportCsv = async () => {
    const visibleCols = table.getVisibleLeafColumns().filter((c) => c.id !== "actions");
    const headers = visibleCols.map((c) =>
      typeof c.columnDef.header === "string" ? c.columnDef.header : c.id,
    );
    const sourceRows = onExportAll
      ? (await onExportAll()).map((item) =>
          visibleCols
            .map((col) => {
              const key = (col.columnDef as any).accessorKey || col.id;
              const str = formatCellExport((item as any)[key]);
              return `"${str.replaceAll('"', '""')}"`;
            })
            .join(","),
        )
      : table.getFilteredRowModel().rows.map((row) =>
          visibleCols
            .map((col) => {
              const str = formatCellExport(row.getValue(col.id));
              return `"${str.replaceAll('"', '""')}"`;
            })
            .join(","),
        );
    const csv = [headers.join(","), ...sourceRows].join("\n");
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
        {(() => {
          const curPage = serverPagination ? serverPagination.page : table.getState().pagination.pageIndex + 1;
          const curPageSize = serverPagination ? serverPagination.pageSize : table.getState().pagination.pageSize;
          const totalRecords = serverPagination ? serverPagination.total : table.getFilteredRowModel().rows.length;
          const totalPages = serverPagination ? serverPagination.totalPages : Math.max(1, table.getPageCount());
          const rangeStart = totalRecords === 0 ? 0 : (curPage - 1) * curPageSize + 1;
          const rangeEnd = Math.min(totalRecords, curPage * curPageSize);
          return (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <span>
                  Showing {rangeStart}–{rangeEnd} of {totalRecords} records · Page {curPage} of {totalPages}
                </span>
                <label className="inline-flex items-center gap-1.5">
                  <span>Rows:</span>
                  <select
                    aria-label="Rows per page"
                    value={curPageSize}
                    onChange={(e) => {
                      const nextSize = Number(e.target.value);
                      if (serverPagination?.onPageSizeChange) {
                        serverPagination.onPageSizeChange(nextSize);
                      } else {
                        table.setPageSize(nextSize);
                      }
                    }}
                    className="h-7 rounded border border-navy/15 bg-white px-1.5 text-xs text-navy"
                  >
                    {[10, 25, 50, 100].map((sz) => (
                      <option key={sz} value={sz}>
                        {sz}
                      </option>
                    ))}
                  </select>
                </label>
                {onClearFilters && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setGlobalFilter("");
                      onClearFilters();
                    }}
                    className="h-7 px-2 text-xs"
                  >
                    Clear Filters
                  </Button>
                )}
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => (serverPagination ? serverPagination.onPageChange(Math.max(1, curPage - 1)) : table.previousPage())}
                  disabled={serverPagination ? curPage <= 1 : !table.getCanPreviousPage()}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => (serverPagination ? serverPagination.onPageChange(Math.min(totalPages, curPage + 1)) : table.nextPage())}
                  disabled={serverPagination ? curPage >= totalPages : !table.getCanNextPage()}
                >
                  Next
                </Button>
              </div>
            </>
          );
        })()}
      </div>
    </div>
  );
}
