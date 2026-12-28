"use client";

import Link from "next/link";
import { Download, Printer, Sparkles } from "lucide-react";
import { DropdownMenu } from "radix-ui";
import { useState } from "react";
import { ChartCard, Legend } from "@/components/charts/chart-card";
import { RankBars, StackedColumns, TrendLine } from "@/components/charts/charts";
import { RangeFilter, readRange } from "@/components/charts/range-filter";
import { Answer } from "@/components/copilot/answer";
import { ConsumptionPanel, NCPanel, QualityPanel } from "@/components/dashboard/panels";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, ErrorState, PageHeader, Segmented, Skeleton } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/table";
import { useGet } from "@/hooks/use-api";
import { useUrlState } from "@/hooks/use-url-state";
import { CATEGORY_COLOR, SERIES } from "@/lib/chart";
import { cn, formatDate, formatNumber, label } from "@/lib/utils";
import { api, withParams } from "@/services/api";
import type { AIPayload, Analytics, Category, ProductionKpis } from "@/types";
import { t } from "@/lib/i18n";

const CATEGORIES: Category[] = ["skincare", "haircare", "dermocosmetics"];
const KPIS: { key: keyof ProductionKpis; label: string; unit: string; digits: number; good: 1 | -1 }[] = [
  { key: "units", label: t("Units produced"), unit: "", digits: 0, good: 1 }, { key: "batches", label: t("Batches completed"), unit: "", digits: 0, good: 1 }, { key: "yield_rate", label: t("Yield"), unit: " %", digits: 1, good: 1 },
  { key: "on_time_rate", label: t("On time"), unit: " %", digits: 1, good: 1 }, { key: "cycle_days", label: t("Cycle time"), unit: ` ${t("days")}`, digits: 1, good: -1 }, { key: "pass_rate", label: t("First-time quality"), unit: " %", digits: 1, good: 1 },
];
const TRENDS = { on_time_rate: { label: t("On time"), unit: "%", target: 90 }, yield_rate: { label: t("Yield"), unit: "%", target: 97 }, cycle_days: { label: t("Cycle time"), unit: "days", target: undefined } } as const;
type Trend = keyof typeof TRENDS;

function Summary({ start, end }: { start: string; end: string }) {
  const [payload, setPayload] = useState<AIPayload | null>(null);
  const [state, setState] = useState<"idle" | "busy" | string>("idle");
  const days = Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86400000) + 1);
  const write = async () => {
    setState("busy");
    try {
      setPayload((await api<{ payload: AIPayload }>("/ai/chat", { method: "POST", body: { message: t("Generate an executive report on operations over the last {0} days.", days) } })).payload);
      setState("idle");
    } catch (error) { setState((error as Error).message); }
  };
  return (
    <Card className="print-block mb-5">
      <CardHeader title={t("Executive summary")} description={t("Written by the copilot from the last days up to today")}><Button size="sm" variant={payload ? "outline" : "primary"} className="no-print" loading={state === "busy"} onClick={() => void write()}><Sparkles />{payload ? t("Write again") : t("Write the summary")}</Button></CardHeader>
      {state !== "idle" && state !== "busy" && <p role="alert" className="px-5 pb-4 text-bad">{state}</p>}
      {state === "busy" && !payload && <div className="space-y-2.5 px-5 pb-5"><Skeleton className="h-4 w-11/12" /><Skeleton className="h-4 w-4/5" /><p className="text-[13px] text-ink-3">{t("A local AI model can take up to half a minute.")}</p></div>}
      {payload && <div className={cn("px-5 pb-5", state === "busy" && "opacity-50")}><Answer payload={payload} /></div>}
    </Card>
  );
}

export default function AnalyticsPage() {
  const url = useUrlState();
  const { start, end, category } = readRange(url);
  const query = useGet<Analytics>("/analytics/overview", { start, end, category });
  const [trend, setTrend] = useState<Trend>("on_time_rate");
  const d = query.data;
  const measure = TRENDS[trend];
  return (
    <>
      <PageHeader title={t("Analytics")} description={<>{formatDate(start)}{" "}{t("to")}{" "}{formatDate(end)}{category && `, ${label(category).toLowerCase()}`}{t(", compared with the period just before")}</>}>
        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild><Button variant="outline"><Download />{t("Export CSV")}</Button></DropdownMenu.Trigger>
          <DropdownMenu.Portal><DropdownMenu.Content align="end" sideOffset={6} className="z-50 w-48 rounded-xl border border-line bg-surface p-1.5 shadow-pop">{["production", "consumption", "quality", "suppliers"].map((dataset) => <DropdownMenu.Item key={dataset} asChild className="block cursor-pointer rounded-lg px-3 py-2 outline-none data-[highlighted]:bg-sage-soft"><a href={withParams("/analytics/export", { dataset, start, end, category })} download>{label(dataset)}</a></DropdownMenu.Item>)}</DropdownMenu.Content></DropdownMenu.Portal>
        </DropdownMenu.Root>
        <Button variant="outline" onClick={() => window.print()}><Printer />{t("Print report")}</Button>
      </PageHeader>
      <div className="no-print mb-5"><RangeFilter url={url} /></div>
      {query.isError ? <Card><ErrorState error={query.error} retry={() => query.refetch()} /></Card> : !d ? <div className="space-y-5"><Skeleton className="h-24" /><Skeleton className="h-80" /></div> : (
        <div className={cn("transition-opacity", query.isPlaceholderData && "opacity-60")}>
          <dl className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3 xl:grid-cols-6">{KPIS.map((k) => {
            const now = d.kpis[k.key], before = d.previous_kpis[k.key];
            const change = now == null || before == null ? null : now - before;
            const text = change === null ? t("no earlier data") : Math.abs(change) < 0.05 ? t("no change") : `${change > 0 ? "+" : "−"}${formatNumber(Math.abs(change), k.digits)}${k.unit === " %" ? " pts" : k.unit}`;
            return <div key={k.key} className="bg-surface px-4 py-3"><dt className="text-[13px] text-ink-2">{k.label}</dt><dd className="text-[23px] font-semibold tabular-nums">{now == null ? "–" : `${formatNumber(now, k.digits)}${k.unit}`}</dd><dd className={cn("text-[13px]", !change || Math.abs(change) < 0.05 ? "text-ink-3" : change * k.good > 0 ? "text-good" : "text-bad")}>{text}</dd></div>;
          })}</dl>
          <Summary start={start} end={end} />
          {d.kpis.batches === 0 ? <Card><EmptyState title={t("No batch was completed in this period")}>{t("Choose a longer period.")}</EmptyState></Card> : (
            <div className="grid gap-5 xl:grid-cols-12">
              <ChartCard className="xl:col-span-7" title={t("Produced and planned units")} description={t("Columns show finished units, the dashed line shows the plan")} table={{ head: [t("Period"), ...CATEGORIES.map(label), t("Total"), t("Planned")], rows: d.production.map((p) => [p.label, p.skincare, p.haircare, p.dermocosmetics, p.units, p.planned]) }}>
                <Legend items={CATEGORIES.map((c) => ({ key: c, label: label(c), color: CATEGORY_COLOR[c] }))} active={category || null} onToggle={(c) => url.set({ category: category === c ? null : c })} />
                <StackedColumns data={d.production} unit={t("units")} series={CATEGORIES.filter((c) => !category || c === category).map((c) => ({ key: c, label: label(c), color: CATEGORY_COLOR[c] }))} target={{ key: "planned", label: "Planned" }} />
              </ChartCard>
              <ChartCard className="xl:col-span-5" title={t("Operational trend")} controls={<Segmented label={t("Measure")} value={trend} onChange={setTrend} options={(Object.keys(TRENDS) as Trend[]).map((k) => ({ value: k, label: TRENDS[k].label }))} />} table={{ head: [t("Period"), t("On time %"), t("Yield %"), t("Cycle days")], rows: d.trends.map((x) => [x.label, x.on_time_rate, x.yield_rate, x.cycle_days]) }}>
                <TrendLine key={trend} data={d.trends} dataKey={trend} name={measure.label} unit={measure.unit} target={measure.target} color={SERIES[0]} height={290} domain={trend === "yield_rate" ? [90, 100] : trend === "on_time_rate" ? [0, 100] : undefined} />
              </ChartCard>
              <ChartCard className="xl:col-span-5" title={t("Causes of delay")} description={t("Days lost by cause")} table={{ head: [t("Cause"), t("Batches"), t("Days lost")], rows: d.delay_causes.map((c) => [label(c.cause), c.batches, c.days_lost]) }}>
                {d.delay_causes.length ? <><RankBars data={d.delay_causes.filter((c) => c.days_lost).map((c) => ({ label: label(c.cause), value: c.days_lost }))} unit={t("days")} color={SERIES[1]} /><ul className="mt-2 space-y-1.5 text-[13px]">{d.delay_causes.map((c) => <li key={c.cause} className="flex flex-wrap items-center gap-1.5"><span className="mr-1 text-ink-3">{label(c.cause)}</span>{c.refs.slice(0, 5).map((r) => <Link key={r.id} href={`/production/${r.id}`} className="rounded-md bg-sage px-2 py-0.5 text-xs font-medium text-emerald-deep hover:bg-sage-2">{r.batch_number}{r.days_late > 0 && `, ${r.days_late} d`}</Link>)}</li>)}</ul></> : <EmptyState title={t("No delay in this period")} />}
              </ChartCard>
              <ConsumptionPanel consumption={d.consumption} className="xl:col-span-7" />
              <QualityPanel points={d.quality} className="xl:col-span-7" />
              <NCPanel rows={d.non_conformities} className="xl:col-span-5" />
              <ChartCard className="xl:col-span-5" title={t("Supplier punctuality")} description={t("Deliveries on time in the period, target 85 %")} table={{ head: [t("Supplier"), t("On time %"), t("Deliveries"), t("Average delay (days)")], rows: d.suppliers.map((s) => [s.name, s.performance.on_time_rate, s.performance.deliveries, s.performance.average_delay_days]) }}>
                {d.suppliers.some((s) => s.performance.on_time_rate !== null) ? <RankBars data={d.suppliers.filter((s) => s.performance.on_time_rate !== null).map((s) => ({ label: s.name, value: s.performance.on_time_rate! })).sort((a, b) => a.value - b.value)} unit="%" target={85} /> : <EmptyState title={t("No delivery in this period")} />}
              </ChartCard>
              <Card className="print-block xl:col-span-7"><CardHeader title={t("Products")} description={t("Completed batches in the period")} /><DataTable rows={d.products} rowKey={(p) => p.product} columns={[
                { key: "p", header: t("Product"), cell: (p) => <><span className="font-medium">{p.product}</span><span className="block text-[13px] text-ink-3">{label(p.category)}</span></> }, { key: "u", header: t("Units"), align: "right", cell: (p) => formatNumber(p.units) }, { key: "b", header: t("Batches"), align: "right", cell: (p) => p.batches }, { key: "y", header: t("Yield"), align: "right", cell: (p) => `${formatNumber(p.yield_rate, 1)} %` }, { key: "o", header: t("On time"), align: "right", cell: (p) => `${formatNumber(p.on_time_rate)} %` },
              ]} /></Card>
            </div>
          )}
        </div>
      )}
    </>
  );
}
