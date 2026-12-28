"use client";

import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import type { UseQueryResult } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import type { Page } from "@/types";
import { EmptyState, ErrorState, Pagination, Skeleton } from "./primitives";
import { t } from "@/lib/i18n";

export interface Column<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  sort?: string;
  align?: "right";
  className?: string;
}

interface Props<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => React.Key;
  onRow?: (row: T) => void;
  rowClass?: (row: T) => string | undefined;
  sort?: string;
  onSort?: (sort: string) => void;
  empty?: React.ReactNode;
}

export function DataTable<T>({ columns, rows, rowKey, onRow, rowClass, sort, onSort, empty }: Props<T>) {
  if (!rows) return <div className="space-y-2.5 p-5">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>;
  if (!rows.length) return <>{empty ?? <EmptyState title={t("Nothing to show")} />}</>;
  return (
    <div className="thin-scroll overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-y border-line bg-canvas/70 text-[13px] text-ink-3">
            {columns.map((c) => {
              const active = c.sort && sort?.replace("-", "") === c.sort;
              const Icon = !active ? ChevronsUpDown : sort!.startsWith("-") ? ArrowDown : ArrowUp;
              return (
                <th key={c.key} scope="col" aria-sort={active ? (sort!.startsWith("-") ? "descending" : "ascending") : undefined}
                  className={cn("px-3 py-2 font-medium whitespace-nowrap first:pl-5 last:pr-5", c.align === "right" && "text-right", c.className)}>
                  {c.sort && onSort ? (
                    <button type="button" className={cn("inline-flex items-center gap-1 hover:text-ink", active && "text-ink")} onClick={() => onSort(active && !sort!.startsWith("-") ? `-${c.sort}` : c.sort!)}>
                      {c.header}<Icon className="size-3.5" />
                    </button>
                  ) : c.header}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)} tabIndex={onRow ? 0 : undefined}
              onClick={onRow ? (e) => { if (!(e.target as HTMLElement).closest("a,button")) onRow(row); } : undefined}
              onKeyDown={onRow ? (e) => { if (e.key === "Enter" && e.target === e.currentTarget) onRow(row); } : undefined}
              className={cn("border-b border-line-2 last:border-0", onRow && "cursor-pointer hover:bg-sage-soft/60 focus-visible:-outline-offset-2", rowClass?.(row))}>
              {columns.map((c) => (
                <td key={c.key} className={cn("px-3 py-2.5 align-middle first:pl-5 last:pr-5", c.align === "right" && "text-right tabular-nums", c.className)}>{c.cell(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Table bound to a paginated endpoint: loading, error, empty and page controls. */
export function QueryTable<T>({ query, page, onPage, ...props }: Omit<Props<T>, "rows"> & { query: UseQueryResult<Page<T>>; page: number; onPage: (p: number) => void }) {
  if (query.isError) return <ErrorState error={query.error} retry={() => query.refetch()} />;
  return (
    <div className={cn("transition-opacity", query.isPlaceholderData && "opacity-60")}>
      <DataTable {...props} rows={query.data?.items} />
      {query.data && <Pagination page={page} size={query.data.size} total={query.data.total} onPage={onPage} />}
    </div>
  );
}
