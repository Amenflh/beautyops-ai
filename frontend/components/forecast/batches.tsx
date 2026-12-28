"use client";

import Link from "next/link";
import { ChartCard, Legend } from "@/components/charts/chart-card";
import { StatusBadge } from "@/components/ui/primitives";
import { cn, daysUntil, formatDate, formatDay, label } from "@/lib/utils";
import { t } from "@/lib/i18n";
import type { BatchForecast } from "@/types/planning";

/** Planned end against expected end, on one time axis. */
export function BatchForecasts({ rows, className }: { rows: BatchForecast[]; className?: string }) {
  const at = rows.flatMap((r) => [daysUntil(r.planned_end), daysUntil(r.predicted_end)]);
  const from = Math.min(0, ...at) - 1, to = Math.max(0, ...at) + 1;
  const x = (day: number) => ((day - from) / (to - from)) * 100;
  return (
    <ChartCard className={className} title={t("Expected end of open batches")} description={t("From the usual time each remaining step takes on released batches")}
      table={{ head: [t("Batch"), t("Status"), t("Planned end"), t("Expected end"), t("Days late")], rows: rows.map((r) => [r.batch_number, label(r.status), formatDate(r.planned_end), formatDate(r.predicted_end), r.predicted_late]) }}>
      <Legend items={[{ key: "planned", label: t("Planned end"), color: "var(--color-idle)" }, { key: "late", label: t("Expected, late"), color: "var(--color-critical)" }, { key: "time", label: t("Expected, on time"), color: "var(--color-chart-1)" }]} />
      <ul className="-mx-2">
        {rows.map((r) => {
          const planned = x(daysUntil(r.planned_end)), expected = x(daysUntil(r.predicted_end)), late = r.predicted_late > 0;
          return (
            <li key={r.id}>
              <Link href={`/production/${r.id}`} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-x-4 gap-y-1 rounded-lg px-2 py-2 hover:bg-sage-soft sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_7rem]">
                <span className="min-w-0"><span className="flex items-center gap-2"><span className="font-medium whitespace-nowrap tabular-nums">{r.batch_number}</span><StatusBadge status={r.status} /></span><span className="block truncate text-[13px] text-ink-3">{r.product}</span></span>
                <span aria-hidden className="relative order-last col-span-2 h-6 sm:order-none sm:col-span-1">
                  <span className="absolute inset-x-0 top-1/2 h-px bg-line" />
                  <span className="absolute inset-y-0 w-px bg-ink-3/50" style={{ left: `${x(0)}%` }} />
                  <span className={cn("absolute top-1/2 h-1 -translate-y-1/2 rounded-full transition-all duration-500", late ? "bg-critical/45" : "bg-chart-1/40")} style={{ left: `${Math.min(planned, expected)}%`, width: `${Math.abs(expected - planned)}%` }} />
                  <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-idle ring-2 ring-surface" style={{ left: `${planned}%` }} />
                  <span className={cn("absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface transition-[left] duration-500", late ? "bg-critical" : "bg-chart-1")} style={{ left: `${expected}%` }} />
                </span>
                <span className="text-right text-[13px] whitespace-nowrap"><span className={cn("block font-semibold tabular-nums", late ? "text-bad" : "text-good")}>{late ? t(r.predicted_late === 1 ? "{0} day late" : "{0} days late", r.predicted_late) : t("on time")}</span><span className="block text-xs text-ink-3 tabular-nums">{formatDay(r.predicted_end)}{r.uncertain && " *"}</span></span>
              </Link>
            </li>
          );
        })}
      </ul>
      {rows.some((r) => r.uncertain) && <p className="mt-2 text-[13px] text-ink-3">{t("* Blocked: the date assumes the batch is released today.")}</p>}
    </ChartCard>
  );
}
