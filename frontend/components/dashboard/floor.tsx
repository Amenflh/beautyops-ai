"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ProductThumb } from "@/components/photos/product-photo";
import { ErrorState, Hint } from "@/components/ui/primitives";
import { useGet } from "@/hooks/use-api";
import { cn, formatDate, formatDay, formatNumber, label } from "@/lib/utils";
import type { Batch, BatchStatus, Page } from "@/types";
import { t } from "@/lib/i18n";

const ORDER: BatchStatus[] = ["blocked", "in_progress", "quality_check", "planned"];
const STAGES = [t("Weighing"), t("Heating"), t("Emulsion"), t("Cool"), t("Fill"), t("Lab")];
const GRID = "grid grid-cols-[minmax(0,1fr)_auto] gap-x-5 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_6.5rem]";
const STATUS_TEXT: Partial<Record<BatchStatus, string>> = { blocked: "text-bad", in_progress: "text-emerald", quality_check: "text-warn", planned: "text-ink-3" };

/** How far the product has gone through the pipe, in percent. */
const fill = (b: Batch) => (b.status === "planned" ? 0 : b.status === "quality_check" ? 91 : ((b.steps_done + (b.status === "in_progress" ? 0.5 : 0)) / STAGES.length) * 100);

function Pipe({ batch: b }: { batch: Batch }) {
  const level = fill(b);
  return (
    <span className="relative block h-3 rounded-full bg-track ring-1 ring-edge ring-inset" role="img" aria-label={t("{0} of 5 manufacturing steps done", b.steps_done)}>
      <span className={cn("absolute inset-y-0 left-0 overflow-hidden rounded-full transition-[width] duration-700 ease-out", b.status === "quality_check" ? "liquid-lab" : "liquid", b.status === "blocked" && "opacity-55")} style={{ width: `${level}%` }}>
        {b.status === "in_progress" && <span className="liquid-flow absolute inset-0" />}
      </span>
      {STAGES.slice(1).map((s, i) => <span key={s} className="absolute inset-y-0 w-px bg-surface/80" style={{ left: `${((i + 1) / STAGES.length) * 100}%` }} />)}
      {b.status === "blocked" && <span className="absolute -inset-y-1.5 w-1.5 rounded-sm bg-critical ring-2 ring-surface" style={{ left: `max(2px, calc(${level}% - 3px))` }} />}
    </span>
  );
}

const situation = (b: Batch) =>
  b.status === "blocked" ? `${label(b.delay_cause)}. ${b.block_reason}`
  : b.status === "quality_check" ? t("Manufactured, waiting for the laboratory")
  : b.status === "planned" ? t("Starts {0} on {1}", formatDate(b.planned_start), t(b.production_line))
  : t("{0} on {1}", t(b.current_step ?? "Running"), t(b.production_line));

/** What is on the lines right now: every open batch is a pipe, filled up to the step it has reached. */
export function ProductionFloor({ category, live, highlight, className }: { category: string; live: number | false; highlight: number | null; className?: string }) {
  const query = useGet<Page<Batch>>("/production/batches", { category, size: 40, sort: "-planned_start" }, { live });
  const lanes = query.data?.items.filter((b) => ORDER.includes(b.status)).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.planned_end.localeCompare(b.planned_end));
  return (
    <section aria-label={t("Production floor")} className={cn("flex min-w-0 flex-col rounded-xl border border-line bg-surface glow relative", className)}>
      <div className="flex items-baseline justify-between gap-4 px-6 pt-5 pb-4">
        <h2 className="text-[17px] font-semibold">{t("Production floor")}</h2>
        <Link href="/production" className="text-[13px] font-medium text-emerald underline-offset-4 hover:underline">{t("All batches")}</Link>
      </div>
      {query.isError ? <div className="m-4 rounded-xl bg-surface text-ink"><ErrorState error={query.error} retry={() => query.refetch()} /></div> : (
        <>
          <div className={cn(GRID, "hidden px-6 pb-1 text-xs text-ink-3 md:grid")} aria-hidden>
            <span />
            <span className="grid grid-cols-6">{STAGES.map((s) => <span key={s} className="truncate text-center">{s}</span>)}</span>
            <span />
          </div>
          <ul className="px-3 pb-3">
            {!lanes && Array.from({ length: 7 }, (_, i) => <li key={i} className="mx-3 my-3 h-10 animate-pulse rounded-lg bg-track" />)}
            {lanes && !lanes.length && <li className="px-3 py-10 text-center text-ink-3">{t("No open batch.")}{" "}<Link href="/production?new=1" className="text-emerald underline underline-offset-4">{t("Plan one")}</Link></li>}
            <AnimatePresence initial={false}>
              {lanes?.map((b) => (
                <motion.li key={b.id} layout="position" exit={{ opacity: 0, x: 32 }} transition={{ duration: 0.35 }}>
                  <Link href={`/production/${b.id}`} className={cn(GRID, "items-center gap-y-2 rounded-xl px-3 py-2.5 transition-colors duration-700 hover:bg-sage-soft hover:duration-100 focus-visible:-outline-offset-2", highlight === b.id && "bg-sage")}>
                    <span className="flex min-w-0 items-center gap-3"><ProductThumb product={b.product} className="size-9" /><span className="min-w-0"><span className="block font-medium tabular-nums">{b.batch_number}</span><span className="block truncate text-[13px] text-ink-3">{b.product.name}</span></span></span>
                    <span className="order-3 col-span-2 min-w-0 md:order-none md:col-span-1">
                      <Pipe batch={b} />
                      <Hint text={t("{0} ({1} units)", situation(b), formatNumber(b.planned_quantity))}><span className={cn("mt-1.5 block truncate text-[13px]", b.status === "blocked" ? "text-bad" : "text-ink-2")}>{situation(b)}</span></Hint>
                    </span>
                    <span className="text-right text-[13px]">
                      <span className={cn("block font-medium", STATUS_TEXT[b.status])}>{label(b.status)}</span>
                      <span className={cn("block tabular-nums", b.days_late > 0 ? "text-bad" : "text-ink-3")}>{b.days_late > 0 ? t("{0} d late", b.days_late) : t("Due {0}", formatDay(b.planned_end))}</span>
                    </span>
                  </Link>
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </>
      )}
    </section>
  );
}
