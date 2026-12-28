"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { ChartCard, Legend } from "@/components/charts/chart-card";
import { StackedColumns, TrendArea, TrendLine } from "@/components/charts/charts";
import { Avatar, Card, CardHeader, Code, EmptyState, Segmented, Select, StatusBadge } from "@/components/ui/primitives";
import type { useUrlState } from "@/hooks/use-url-state";
import { CATEGORY_COLOR, INSPECTION_COLOR, SERIES, SEVERITY_COLOR, STATUS_COLOR } from "@/lib/chart";
import { isMonthly, periodRange } from "@/lib/range";
import { cn, daysUntil, formatDate, formatNumber, formatQty, label, timeAgo } from "@/lib/utils";
import type { Activity, Batch, BatchStatus, Category, Dashboard, InspectionStatus, NCCount, Severity } from "@/types";
import { t } from "@/lib/i18n";

type Url = ReturnType<typeof useUrlState>;
const CATEGORIES: Category[] = ["skincare", "haircare", "dermocosmetics"];

export function VolumePanel({ data, url, className }: { data: Dashboard; url: Url; className?: string }) {
  const [metric, setMetric] = useState<"units" | "batches">("units");
  const monthly = isMonthly(data.start, data.end);
  const shown = CATEGORIES.filter((c) => !data.category || c === data.category);
  const total = data.production_volume.reduce((s, p) => s + p[metric], 0);
  const canZoom = data.production_volume.length > 1;
  return (
    <ChartCard className={className} title={t("Production volume")} description={t("{0} {1} finished from {2} to {3}", formatNumber(total), t(metric), formatDate(data.start), formatDate(data.end))}
      controls={<Segmented label={t("Measure")} value={metric} onChange={setMetric} options={[{ value: "units", label: t("Units") }, { value: "batches", label: t("Batches") }]} />}
      table={{ head: [t("Period"), ...CATEGORIES.map(label), t("Total"), t("Planned"), t("Batches")], rows: data.production_volume.map((p) => [p.label, p.skincare, p.haircare, p.dermocosmetics, p.units, p.planned, p.batches]) }}>
      {metric === "units" && <Legend items={CATEGORIES.map((c) => ({ key: c, label: label(c), color: CATEGORY_COLOR[c] }))} active={data.category} onToggle={(c) => url.set({ category: data.category === c ? null : c })} />}
      <StackedColumns data={data.production_volume} unit={t(metric)} height={metric === "units" ? 380 : 412}
        series={metric === "units" ? shown.map((c) => ({ key: c, label: label(c), color: CATEGORY_COLOR[c] })) : [{ key: "batches", label: t("Batches"), color: SERIES[0] }]}
        note={canZoom ? t("Click to zoom into this period") : undefined}
        onSelect={canZoom ? (i) => url.set({ ...periodRange(data.production_volume[i].period, monthly), range: null }, true) : undefined} />
    </ChartCard>
  );
}

export function StatusPanel({ data, className }: { data: Dashboard; className?: string }) {
  const rows = data.status_distribution;
  const total = rows.reduce((s, r) => s + r.count, 0);
  const [hover, setHover] = useState<BatchStatus | null>(null);
  const focus = rows.find((r) => r.status === hover);
  let offset = 0;
  const R = 70, length = 2 * Math.PI * R;
  return (
    <ChartCard className={className} title={t("Batch status")} description={t("All batches in the period, select one to open the list")} table={{ head: [t("Status"), t("Batches"), t("Units")], rows: rows.map((r) => [label(r.status), r.count, r.units]) }}>
      <div className="flex flex-col items-center gap-5 sm:flex-row xl:flex-col 2xl:flex-row">
        <div className="relative size-44 shrink-0">
          <svg viewBox="0 0 180 180" className="-rotate-90" aria-hidden>
            <circle cx="90" cy="90" r={R} fill="none" stroke="var(--color-track)" strokeWidth="18" />
            {total > 0 && rows.map((r) => {
              const part = (r.count / total) * length;
              const arc = <circle key={r.status} cx="90" cy="90" r={R} fill="none" stroke={STATUS_COLOR[r.status]} strokeWidth={hover === r.status ? 24 : 18} strokeDasharray={`${Math.max(0, part - 2.5)} ${length}`} strokeDashoffset={-offset} className={cn("transition-all duration-300", hover && hover !== r.status && "opacity-35")} onMouseEnter={() => setHover(r.status)} onMouseLeave={() => setHover(null)} />;
              offset += part;
              return r.count ? arc : null;
            })}
          </svg>
          <p className="pointer-events-none absolute inset-0 grid place-content-center text-center"><span className="text-3xl font-semibold tabular-nums">{focus?.count ?? total}</span><span className="text-[13px] text-ink-3">{focus ? label(focus.status).toLowerCase() : t("batches")}</span></p>
        </div>
        <ul className="w-full min-w-0 flex-1">
          {rows.map((r) => (
            <li key={r.status}>
              <Link href={`/production?status=${r.status}`} onMouseEnter={() => setHover(r.status)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(r.status)} onBlur={() => setHover(null)} className="flex items-center gap-2.5 rounded-md px-2 py-1.5 hover:bg-sage-soft">
                <span className="size-2.5 rounded-[3px]" style={{ background: STATUS_COLOR[r.status] }} /><span className="text-ink-2">{label(r.status)}</span><span className="ml-auto font-medium tabular-nums">{r.count}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  );
}

export function StockPanel({ data, className }: { data: Dashboard; className?: string }) {
  const [sort, setSort] = useState<"ratio" | "cover">("ratio");
  const rows = [...data.stock_levels].sort((a, b) => sort === "ratio" ? (a.ratio ?? 1e9) - (b.ratio ?? 1e9) : (a.days_of_cover ?? 1e9) - (b.days_of_cover ?? 1e9));
  const MAX = 300; // three times the minimum fills the row
  return (
    <ChartCard className={className} title={t("Raw material stock")} description={t("Usable quantity compared with the minimum level (vertical mark)")}
      controls={<Segmented label={t("Sort")} value={sort} onChange={setSort} options={[{ value: "ratio", label: t("Level") }, { value: "cover", label: t("Days left") }]} />}
      table={{ head: [t("Material"), t("Usable"), t("Minimum"), t("% of minimum"), t("Days of cover")], rows: rows.map((r) => [r.name, r.usable, r.min_stock, r.ratio, r.days_of_cover]) }}>
      <ul className="thin-scroll -mx-2 max-h-[330px] overflow-y-auto">
        {rows.map((r) => (
          <motion.li key={r.id} layout transition={{ duration: 0.35 }}>
            <Link href={`/inventory?material=${r.id}`} className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_6.5rem] items-center gap-3 rounded-md px-2 py-1.5 hover:bg-sage-soft">
              <span className="truncate text-[13px]">{r.name}</span>
              <span className="relative h-2.5 rounded-[3px] bg-track">
                <span className="absolute inset-y-0 left-0 rounded-[3px] transition-[width] duration-500" style={{ width: `${(Math.min(r.ratio ?? MAX, MAX) / MAX) * 100}%`, background: r.state === "ok" ? "var(--color-chart-1)" : r.state === "low" ? "var(--color-low)" : "var(--color-critical)" }} />
                <span className="absolute -inset-y-1 w-0.5 rounded bg-ink" style={{ left: `${(100 / MAX) * 100}%` }} />
              </span>
              <span className="text-right text-[13px] tabular-nums">{sort === "ratio" ? <><span className={r.state === "ok" ? "" : "font-semibold text-warn"}>{formatNumber(r.usable, 1)}</span><span className="text-ink-3"> / {formatQty(r.min_stock, r.unit)}</span></> : r.days_of_cover === null ? <span className="text-ink-3">{t("no forecast")}</span> : t("{0} days", formatNumber(r.days_of_cover))}</span>
            </Link>
          </motion.li>
        ))}
      </ul>
    </ChartCard>
  );
}

export function ConsumptionPanel({ consumption, className }: { consumption: Dashboard["consumption"]; className?: string }) {
  const [chosen, setChosen] = useState("");
  const material = consumption.series.includes(chosen) ? chosen : "";
  const points = consumption.points.map((p) => ({ label: p.label, value: material ? Number(p[material]) : consumption.series.reduce((s, k) => s + Number(p[k]), 0) }));
  return (
    <ChartCard className={className} title={t("Material consumption")} description={t("{0} kg issued to production in the period", formatNumber(points.reduce((s, p) => s + p.value, 0)))}
      controls={<Select aria-label={t("Material")} className="w-44" value={material} onChange={(e) => setChosen(e.target.value)}><option value="">{t("All materials")}</option>{consumption.series.map((s) => <option key={s} value={s}>{s === "Other" ? t("Other materials") : s}</option>)}</Select>}
      table={{ head: [t("Period"), ...consumption.series], rows: consumption.points.map((p) => [p.label as string, ...consumption.series.map((s) => Number(p[s]))]) }}>
      <TrendArea data={points} dataKey="value" name={material || t("All materials")} color={SERIES[0]} unit="kg" height={320} />
    </ChartCard>
  );
}

const RESULTS: InspectionStatus[] = ["passed", "requires_review", "failed", "pending"];
export function QualityPanel({ points, className }: { points: Dashboard["quality_results"]; className?: string }) {
  const [view, setView] = useState<"results" | "rate">("results");
  return (
    <ChartCard className={className} title={t("Quality control results")} description={view === "results" ? t("Inspections by result") : t("Share of decided inspections that passed")}
      controls={<Segmented label={t("View")} value={view} onChange={setView} options={[{ value: "results", label: t("Results") }, { value: "rate", label: t("Pass rate") }]} />}
      table={{ head: [t("Period"), ...RESULTS.map(label), t("Pass rate %")], rows: points.map((p) => [p.label, ...RESULTS.map((r) => p[r]), p.pass_rate]) }}>
      {view === "results" ? <>
        <Legend items={RESULTS.map((r) => ({ key: r, label: label(r), color: INSPECTION_COLOR[r] }))} />
        <StackedColumns data={points} height={220} series={RESULTS.map((r) => ({ key: r, label: label(r), color: INSPECTION_COLOR[r] }))} />
      </> : <TrendLine data={points} dataKey="pass_rate" name={t("Pass rate")} color={SERIES[0]} unit="%" target={95} height={252} domain={[60, 100]} />}
    </ChartCard>
  );
}

const SEVERITIES: Severity[] = ["critical", "major", "minor"];
export function NCPanel({ rows, className }: { rows: NCCount[]; className?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.total));
  return (
    <ChartCard className={className} title={t("Non-conformities by category")} description={t("Detected in the period, by severity")} table={{ head: [t("Category"), ...SEVERITIES.map(label), t("Total")], rows: rows.map((r) => [label(r.category), r.critical, r.major, r.minor, r.total]) }}>
      <Legend items={SEVERITIES.map((s) => ({ key: s, label: label(s), color: SEVERITY_COLOR[s] }))} />
      {rows.length ? (
        <ul className="-mx-2 pt-1">
          {rows.map((r) => (
            <li key={r.category}>
              <Link href={`/quality?tab=nc&category=${r.category}`} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_1.5rem] items-center gap-3 rounded-md px-2 py-2 hover:bg-sage-soft">
                <span className="truncate text-[13px]">{label(r.category)}</span>
                <span className="flex h-4 gap-0.5" style={{ width: `${(r.total / max) * 100}%` }}>{SEVERITIES.map((s) => r[s] > 0 && <span key={s} title={`${r[s]} ${s}`} className="rounded-[3px]" style={{ flexGrow: r[s], background: SEVERITY_COLOR[s] }} />)}</span>
                <span className="text-right font-medium tabular-nums">{r.total}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <EmptyState title={t("No non-conformity in this period")} />}
    </ChartCard>
  );
}

export function DeadlinesPanel({ rows, className }: { rows: Batch[]; className?: string }) {
  const router = useRouter();
  return (
    <Card className={className}>
      <CardHeader title={t("Production deadlines")} description={t("Overdue first, then the next batches due")} />
      {rows.length ? (
        <ul className="px-2 pb-3">
          {rows.map((b) => {
            const days = daysUntil(b.planned_end);
            return (
              <li key={b.id}>
                <button type="button" onClick={() => router.push(`/production/${b.id}`)} className="flex w-full items-center gap-4 rounded-lg px-3 py-2 text-left hover:bg-sage-soft">
                  <span className={cn("w-16 shrink-0 text-[13px] font-semibold tabular-nums", days < 0 ? "text-bad" : days <= 3 ? "text-warn" : "text-ink-2")}>{days < 0 ? t("{0} d late", -days) : days === 0 ? t("Today") : t("In {0} d", days)}</span>
                  <span className="min-w-0 flex-1"><Code>{b.batch_number}</Code><span className="block truncate text-[13px] text-ink-3">{b.product.name}, {formatNumber(b.planned_quantity)}{" "}{t("units")}</span></span>
                  <StatusBadge status={b.status} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : <EmptyState title={t("No deadline ahead")} />}
    </Card>
  );
}

const ACTIVITY_LINK: Record<string, (id: number) => string> = {
  batch: (id) => `/production/${id}`, material: (id) => `/inventory?material=${id}`, product: (id) => `/products/${id}`, supplier: (id) => `/suppliers?supplier=${id}`,
};
export function ActivityList({ items }: { items: Activity[] }) {
  if (!items.length) return <EmptyState title={t("No activity yet")} />;
  return (
    <ul>
      <AnimatePresence initial={false}>
        {items.map((a) => {
          const href = a.entity_id ? ACTIVITY_LINK[a.entity_type]?.(a.entity_id) : undefined;
          const body = <><Avatar name={a.user?.full_name ?? "System"} /><span className="min-w-0"><span className="block">{a.description}</span><span className="text-[13px] text-ink-3">{a.user?.full_name ?? t("System")}, {timeAgo(a.created_at)}</span></span></>;
          return (
            <motion.li key={a.id} layout initial={{ opacity: 0, y: -12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3 }}>
              {href ? <Link href={href} className="flex gap-3 rounded-lg px-3 py-2 hover:bg-sage-soft">{body}</Link> : <div className="flex gap-3 px-3 py-2">{body}</div>}
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}
