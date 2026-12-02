import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

export interface DataTableColumn<T> {
  key: string;
  header: string;
  className?: string;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  data: T[];
  rowKey: (row: T) => string;
  isLoading: boolean;
  emptyMessage?: string;
  page: number;
  pageSize: number;
  totalCount: number;
  onPageChange: (nextPage: number) => void;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  isLoading,
  emptyMessage = "No matching records found.",
  page,
  pageSize,
  totalCount,
  onPageChange,
  onRowClick,
}: DataTableProps<T>) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return (
    <div className="overflow-hidden">
      <div className="scroll-region max-h-128 overflow-y-auto pr-0.5 md:overflow-x-auto">
        <table className="block min-w-full text-left text-sm md:table md:divide-y md:divide-line">
          <thead className="sticky top-0 z-10 hidden bg-subtle text-xs font-medium text-muted md:table-header-group">
            <tr>
              {columns.map((col, idx) => (
                <th
                  key={col.key}
                  scope="col"
                  className={`px-4 py-2.5 ${idx === 0 ? "rounded-l-lg" : ""} ${
                    idx === columns.length - 1 ? "rounded-r-lg" : ""
                  } ${col.className ?? ""}`}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="block space-y-3 bg-surface md:table-row-group md:space-y-0 md:divide-y md:divide-line">
            {isLoading ? (
              Array.from({ length: 5 }).map((_, idx) => (
                <tr
                  key={idx}
                  data-testid="table-skeleton-row"
                  className="block rounded-card border border-line p-4 md:table-row md:rounded-none md:border-0 md:p-0"
                >
                  {columns.map((col) => (
                    <td key={col.key} className="block py-1.5 md:table-cell md:px-4 md:py-3.5">
                      <div className="h-3.5 w-3/4 rounded-full bg-subtle" />
                    </td>
                  ))}
                </tr>
              ))
            ) : data.length === 0 ? (
              <tr className="block md:table-row">
                <td
                  colSpan={columns.length}
                  className="block px-4 py-12 text-center text-sm text-muted md:table-cell"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              data.map((row) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={`block rounded-card border border-line bg-surface p-4 md:table-row md:rounded-none md:border-0 md:p-0 ${
                    onRowClick
                      ? "cursor-pointer transition-colors duration-150 hover:bg-canvas"
                      : ""
                  }`}
                >
                  {columns.map((col, idx) => (
                    <td
                      key={col.key}
                      className={`flex items-center justify-between gap-3 py-1.5 md:table-cell md:px-4 md:py-3.5 md:align-middle ${
                        idx === 0 ? "border-b border-line pb-2.5 md:border-b-0 md:pb-3.5" : ""
                      } ${col.className ?? ""}`}
                    >
                      {idx > 0 && (
                        <span className="shrink-0 text-xs font-medium text-muted md:hidden">
                          {col.header}
                        </span>
                      )}
                      <div className={idx === 0 ? "min-w-0 flex-1" : "min-w-0 text-right md:text-left"}>
                        {col.render(row)}
                      </div>
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex flex-col items-start justify-between gap-2 border-t border-line pt-3 text-xs text-body sm:mt-0 sm:flex-row sm:items-center">
        <span>
          Page <strong className="font-semibold text-ink">{page}</strong> of{" "}
          <strong className="font-semibold text-ink">{totalPages}</strong> ({totalCount} total)
        </span>
        <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
          <button
            type="button"
            disabled={page <= 1 || isLoading}
            onClick={() => onPageChange(page - 1)}
            className="btn-secondary btn-compact flex-1 sm:flex-initial"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Previous
          </button>
          <button
            type="button"
            disabled={page >= totalPages || isLoading}
            onClick={() => onPageChange(page + 1)}
            className="btn-secondary btn-compact flex-1 sm:flex-initial"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
