"use client";

import Link from "next/link";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { ProductThumb } from "@/components/photos/product-photo";
import { AnimatedNumber } from "@/components/ui/animated-number";
import { Skeleton } from "@/components/ui/primitives";
import { useGet } from "@/hooks/use-api";
import { t } from "@/lib/i18n";
import { cn, formatDate, formatMoney, formatNumber, TONE_TEXT } from "@/lib/utils";
import type { Dashboard, KpiKey, Page, Product, Tone } from "@/types";

export interface Kpi { name: string; value: number; unit?: string; digits?: number; empty?: boolean; note: React.ReactNode; tone?: Tone; href: string; history?: number[] }

/** Twelve weekly points. The pointer picks a week and the figure above shows its value. */
function Sparkline({ values, tone, at, onPick }: { values: number[]; tone: Tone; at: number | null; onPick: (i: number | null) => void }) {
  const min = Math.min(...values), span = Math.max(...values) - min || 1;
  const x = (i: number) => (i / (values.length - 1)) * 100;
  const y = (v: number) => 27 - ((v - min) / span) * 22;
  const line = values.map((v, i) => `${i ? "L" : "M"}${x(i)} ${y(v)}`).join("");
  const picked = at ?? values.length - 1;
  const color = tone === "bad" ? "var(--color-critical)" : tone === "warn" ? "var(--color-chart-2)" : "var(--color-chart-1)";
  return (
    <span aria-hidden className="relative mt-2 block h-8" onPointerLeave={() => onPick(null)}
      onPointerMove={(e) => { const box = e.currentTarget.getBoundingClientRect(); onPick(Math.min(values.length - 1, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * (values.length - 1))))); }}>
      <svg viewBox="0 0 100 32" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
        <motion.path d={`${line}L100 32L0 32Z`} fill={color} initial={{ opacity: 0 }} animate={{ opacity: 0.1 }} transition={{ delay: 0.5, duration: 0.5 }} />
        <motion.path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: "easeOut" }} />
      </svg>
      {at !== null && <span className="absolute inset-y-0 w-px bg-ink/25" style={{ left: `${x(picked)}%` }} />}
      <span className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-surface" style={{ left: `${x(picked)}%`, top: `${(y(values[picked]) / 32) * 100}%`, background: color }} />
    </span>
  );
}

export function KpiCell({ kpi, days, children }: { kpi: Kpi; days?: string[]; children?: React.ReactNode }) {
  const [at, setAt] = useState<number | null>(null);
  // Remembers the last value to show what a live event has just changed.
  const [last, setLast] = useState({ value: kpi.value, delta: 0, stamp: 0 });
  if (last.value !== kpi.value) setLast({ value: kpi.value, delta: kpi.value - last.value, stamp: last.stamp + 1 });
  const { history, tone = "neutral" } = kpi;
  const past = at !== null && history && at < history.length - 1 ? history[at] : null;
  return (
    <Link href={kpi.href} className="group relative flex flex-col bg-surface/95 px-4 py-3.5 transition-colors hover:bg-surface focus-visible:-outline-offset-2">
      {last.stamp > 0 && <motion.span key={last.stamp} aria-hidden className="pointer-events-none absolute inset-0 bg-sage" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 2 }} />}
      <span className="relative text-[13px] text-ink-2">{kpi.name}</span>
      <span className="relative mt-0.5 text-[26px] leading-tight font-semibold tracking-tight">
        {past !== null ? <span className="text-ink-2 tabular-nums">{formatNumber(past, kpi.digits)}</span> : kpi.empty ? "–" : <AnimatedNumber value={kpi.value} digits={kpi.digits} from={history?.[0] ?? 0} />}
        {kpi.unit && !kpi.empty && <span className="ml-1 text-[13px] font-medium text-ink-3">{kpi.unit}</span>}
        <AnimatePresence>
          {last.stamp > 0 && last.delta !== 0 && (
            <motion.span key={last.stamp} initial={{ opacity: 0, y: 8 }} animate={{ opacity: [0, 1, 1, 0], y: [8, 0, 0, -6] }} transition={{ duration: 3.2, times: [0, 0.1, 0.8, 1] }}
              className="absolute top-1 ml-2 rounded-md bg-tip px-1.5 py-0.5 text-xs font-semibold tracking-normal text-white tabular-nums">{last.delta > 0 ? "+" : "−"}{formatNumber(Math.abs(last.delta), kpi.digits)}</motion.span>
          )}
        </AnimatePresence>
      </span>
      <span className={cn("relative mt-0.5 min-h-5 text-[13px]", past === null && tone !== "neutral" ? TONE_TEXT[tone] : "text-ink-3")}>{past !== null && days ? t("on {0}", formatDate(days[at!])) : kpi.note}</span>
      <span className="relative mt-auto">{children ?? (history && <Sparkline values={history} tone={tone} at={at} onPick={setAt} />)}</span>
    </Link>
  );
}

export const KpiGrid = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <section aria-label={t("Key figures")} className={cn("glow relative grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line shadow-card sm:grid-cols-3 xl:grid-cols-6", className)}>{children}</section>
);

export function KpiStrip({ kpis: k, history }: { kpis?: Dashboard["kpis"]; history?: Dashboard["kpi_history"] }) {
  const products = useGet<Page<Product>>("/products", { size: 100 });
  if (!k) return <Skeleton className="h-36" />;
  const change = k.previous_monthly_units ? ((k.monthly_units - k.previous_monthly_units) / k.previous_monthly_units) * 100 : null;
  const past = (key: KpiKey) => history?.[key];
  const items: Kpi[] = [
    {
      name: t("Units, last 30 days"), value: k.monthly_units, href: "/production?status=completed", history: past("monthly_units"),
      note: change === null ? t("{0} batches", k.monthly_batches) : (
        <span className={cn("inline-flex items-center gap-1", change >= 0 ? "text-good" : "text-bad")}>
          {change >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}{formatNumber(Math.abs(change), 1)} {t("% in a month")}
        </span>
      ),
    },
    { name: t("Active batches"), value: k.active_batches, history: past("active_batches"), note: k.blocked_batches ? t("plus {0} blocked", k.blocked_batches) : t("none blocked"), tone: k.blocked_batches ? "bad" : "neutral", href: k.blocked_batches ? "/production?status=blocked" : "/production" },
    { name: t("Critical stock"), value: k.critical_stock, history: past("critical_stock"), note: t("below the minimum level"), tone: k.critical_stock ? "warn" : "good", href: "/inventory?state=low" },
    { name: t("Checks pending"), value: k.pending_checks, history: past("pending_checks"), note: k.requires_review ? t("{0} need a review", k.requires_review) : t("no review needed"), tone: k.requires_review ? "warn" : "neutral", href: "/quality?status=pending" },
    { name: t("Stock value"), value: k.stock_value, unit: "TND", history: past("stock_value"), note: k.expired_value ? t("{0} expired", formatMoney(k.expired_value)) : t("nothing expired"), tone: k.expired_value ? "warn" : "neutral", href: "/inventory?sort=-stock_value" },
  ];
  return (
    <KpiGrid>
      {items.map((i) => <KpiCell key={i.name} kpi={i} days={history?.days} />)}
      <KpiCell kpi={{ name: t("Products"), value: k.total_products, note: t("{0} in development", k.products_in_development), href: "/products" }}>
        <span aria-hidden className="mt-2 flex h-8 overflow-hidden rounded-md">{products.data?.items.slice(0, 6).map((p) => <ProductThumb key={p.id} product={p} className="h-8 w-auto flex-1 rounded-none transition-[flex-grow] duration-300 hover:grow-[2.5]" />)}</span>
      </KpiCell>
    </KpiGrid>
  );
}
