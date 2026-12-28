"use client";

import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Pause, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { ProductThumb } from "@/components/photos/product-photo";
import { Skeleton } from "@/components/ui/primitives";
import { useGet, useStill } from "@/hooks/use-api";
import { t } from "@/lib/i18n";
import { cn, formatNumber, label } from "@/lib/utils";
import type { Batch, Dashboard, Page } from "@/types";

const STAGES = [
  { key: "materials", name: t("Raw materials") }, { key: "weighing", name: t("Weighing") }, { key: "heating", name: t("Heating") }, { key: "emulsion", name: t("Emulsion") },
  { key: "cooling", name: t("Cooling") }, { key: "filling", name: t("Filling") }, { key: "lab", name: t("Laboratory") },
];
const PAUSE = 6500;
const OPEN = ["in_progress", "blocked", "quality_check"];
/** The tile a batch belongs to: the step it is waiting to finish, or the laboratory. */
const stageOf = (b: Batch) => (b.status === "quality_check" ? 6 : Math.min(b.steps_done + 1, 6));

/** From raw material to laboratory: one photo per stage, with the records that are there right now. */
export function Journey({ data: d, category, live, highlight }: { data?: Dashboard; category: string; live: number | false; highlight: number | null }) {
  const query = useGet<Page<Batch>>("/production/batches", { category, size: 40, sort: "-planned_start" }, { live });
  const still = useStill();
  const [picked, setPicked] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [held, setHeld] = useState(false);
  const batches = query.data?.items.filter((b) => OPEN.includes(b.status)) ?? [];
  // A simulated event brings its own stage forward.
  const moved = highlight === null ? undefined : batches.find((b) => b.id === highlight);
  const active = moved ? stageOf(moved) : picked;
  const running = playing && !held && !still && !moved;
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => setPicked((active + 1) % STAGES.length), PAUSE);
    return () => clearTimeout(timer);
  }, [running, active]);

  if (!d || !query.data) return <Skeleton className="h-[420px]" />;
  const low = d.stock_levels.filter((m) => m.state !== "ok");
  const at = (i: number) => batches.filter((b) => stageOf(b) === i);
  return (
    <section aria-label={t("From raw material to laboratory")} onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)} className="relative">
      <div className="flex h-[620px] flex-col gap-1 overflow-hidden rounded-2xl md:h-[400px] md:flex-row">
        {STAGES.map((stage, i) => {
          const here = i ? at(i) : [];
          const count = i ? here.length : low.length;
          const alarm = i ? here.some((b) => b.status === "blocked") : low.length > 0;
          const on = i === active;
          return (
            <div key={stage.key} className={cn("relative min-h-0 min-w-0 basis-0 overflow-hidden bg-navy transition-[flex-grow] duration-700 ease-[cubic-bezier(.3,.8,.2,1)] motion-reduce:transition-none", on ? "grow-[9]" : "grow")}>
              <Image src={`/photos/${stage.key}.webp`} alt="" fill sizes="(min-width: 768px) 900px, 100vw" loading="eager" className={cn("object-cover transition-transform duration-[7000ms] ease-out motion-reduce:transition-none", on ? "scale-110" : "scale-100")} />
              <div className={cn("absolute inset-0 transition-opacity duration-500", on ? "bg-gradient-to-t from-navy/95 via-navy/70 to-navy/55 md:via-navy/55 md:to-navy/5" : "bg-navy/60")} />
              {!on && (
                <button type="button" onClick={() => setPicked(i)} aria-label={t("{0}, {1} open", stage.name, count)} className="absolute inset-0 flex items-center justify-between gap-3 px-4 text-white hover:bg-white/10 focus-visible:-outline-offset-4 focus-visible:outline-white md:flex-col md:px-0 md:pt-14 md:pb-4">
                  <span className="text-[15px] font-medium md:[writing-mode:vertical-rl] md:rotate-180">{stage.name}</span>
                  <span className={cn("grid size-7 place-items-center rounded-md text-[13px] font-semibold tabular-nums", !count ? "bg-white/15" : alarm ? "bg-critical" : "bg-emerald")}>{count}</span>
                </button>
              )}
              <AnimatePresence>
                {on && (
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.3, duration: 0.4 } }} exit={{ opacity: 0, transition: { duration: 0.12 } }} className="absolute inset-x-0 bottom-0 p-5 text-white md:min-w-[420px] md:p-6">
                    <h2 className="text-[26px] leading-tight font-semibold">{stage.name}</h2>
                    <p className="mt-1 max-w-[56ch] text-[#d5dbe4]">{i === 0 ? (low.length ? t("{0} materials below their minimum", low.length) : t("Every material is above its minimum")) : here.length ? (here.length === 1 ? t("1 batch at this stage") : t("{0} batches at this stage", here.length)) : t("No batch at this stage right now")}{i === 6 && d.kpis.pending_checks > 0 && `, ${t("{0} checks waiting", d.kpis.pending_checks)}`}</p>
                    <ul className="mt-4 flex flex-wrap gap-2">
                      {i === 0 ? low.slice(0, 3).map((m) => (
                        <li key={m.id}><Link href={`/inventory?material=${m.id}`} className="block rounded-lg bg-surface/95 px-3 py-2 text-ink hover:bg-surface focus-visible:outline-white">
                          <span className="block font-medium">{m.name}</span>
                          <span className="mt-1.5 block h-1.5 w-40 overflow-hidden rounded-full bg-track"><span className="block h-full rounded-full bg-critical" style={{ width: `${Math.min(m.ratio ?? 0, 100)}%` }} /></span>
                          <span className="mt-1 block text-[13px] text-ink-2">{t("{0} of {1} {2}", formatNumber(m.usable, 1), formatNumber(m.min_stock, 1), m.unit)}</span>
                        </Link></li>
                      )) : here.slice(0, 3).map((b) => (
                        <li key={b.id}><Link href={`/production/${b.id}`} className={cn("flex items-center gap-3 rounded-lg bg-surface/95 py-2 pr-4 pl-2 text-ink hover:bg-surface focus-visible:outline-white", highlight === b.id && "ring-3 ring-[#4fb3a6]")}>
                          <ProductThumb product={b.product} className="size-12" />
                          <span className="min-w-0"><span className="block font-medium tabular-nums">{b.batch_number}</span><span className="block max-w-52 truncate text-[13px] text-ink-2">{b.product.name}</span><span className={cn("block text-[13px] font-medium", b.status === "blocked" ? "text-bad" : "text-emerald")}>{b.status === "blocked" ? label(b.delay_cause) : label(b.status)}</span></span>
                        </Link></li>
                      ))}
                    </ul>
                  </motion.div>
                )}
              </AnimatePresence>
              {on && running && <motion.span key={`${active}-${running}`} aria-hidden className="absolute inset-x-0 bottom-0 h-1 origin-left bg-[#4fb3a6]" initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: PAUSE / 1000, ease: "linear" }} />}
            </div>
          );
        })}
      </div>
      <button type="button" onClick={() => setPlaying(!playing)} aria-pressed={!playing} aria-label={playing ? t("Pause the tour") : t("Resume the tour")} className="absolute top-3 right-3 grid size-9 place-items-center rounded-lg bg-navy/70 text-white hover:bg-navy focus-visible:outline-white">{playing ? <Pause className="size-4" /> : <Play className="size-4" />}</button>
    </section>
  );
}
