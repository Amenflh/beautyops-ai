"use client";

import Link from "next/link";
import { useState } from "react";
import { ChartCard, Legend } from "@/components/charts/chart-card";
import { buttonVariants } from "@/components/ui/button";
import { addDays, cn, daysUntil, formatDate, formatDay, formatMoney, formatNumber, formatQty } from "@/lib/utils";
import { t } from "@/lib/i18n";
import type { ForecastEvent, MaterialForecast } from "@/types/planning";

const color = (level: number, min: number) => (level <= 0 ? "var(--color-critical)" : level < min ? "var(--color-caution)" : "var(--color-chart-1)");

function Skyline({ m, at, onPick }: { m: MaterialForecast; at: number | null; onPick: (day: number | null) => void }) {
  const top = Math.max(...m.levels, m.min_stock, 0.001), n = m.levels.length;
  const deliveries = m.events.filter((e) => e.kind === "delivery").map((e) => daysUntil(e.day));
  return (
    <span aria-hidden className={cn("relative flex h-9 items-end", n < 40 ? "gap-0.5" : "gap-px")} onPointerLeave={() => onPick(null)}
      onPointerMove={(e) => { const box = e.currentTarget.getBoundingClientRect(); onPick(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n)))); }}>
      <span className="absolute inset-x-0 border-t border-dashed border-ink-3/60" style={{ bottom: `${(m.min_stock / top) * 100}%` }} />
      {m.levels.map((level, i) => <span key={i} className={cn("min-w-0 flex-1 rounded-t-[2px] transition-[height,background-color,opacity] duration-300", at !== null && at !== i && "opacity-50")} style={{ height: level <= 0 ? 4 : `max(${(level / top) * 100}%, 2px)`, background: color(level, m.min_stock) }} />)}
      {deliveries.map((d, i) => d < n && <span key={i} className="absolute -inset-y-0.5 w-0.5 rounded bg-info" style={{ left: `${((d + 0.5) / n) * 100}%` }} />)}
    </span>
  );
}

const outcome = (m: MaterialForecast) => (m.stockout ? t("out on {0}", formatDay(m.stockout)) : m.below_min ? t("low on {0}", formatDay(m.below_min)) : t("covered"));

/** One small skyline per material: a bar is the usable stock of a day. It moves with the scenario. */
export function Runway({ materials, days, className }: { materials: MaterialForecast[]; days: number; className?: string }) {
  const [chosen, setChosen] = useState<number | null>(null);
  const [hover, setHover] = useState<{ id: number; day: number } | null>(null);
  const current = materials.find((m) => m.id === chosen) ?? materials[0];
  return (
    <ChartCard className={className} title={t("Stock, day by day")} description={t("Planned batches first, then the usual pace. New orders are not counted.")}
      table={{ head: [t("Material"), t("Usable"), t("Minimum"), t("Below minimum"), t("Out of stock"), t("To order")], rows: materials.map((m) => [`${m.name} (${m.unit})`, m.usable, m.min_stock, m.below_min ? formatDate(m.below_min) : null, m.stockout ? formatDate(m.stockout) : null, m.order?.quantity ?? null]) }}>
      <Legend items={[{ key: "ok", label: t("Above the minimum"), color: "var(--color-chart-1)" }, { key: "low", label: t("Below the minimum"), color: "var(--color-caution)" }, { key: "out", label: t("Out of stock"), color: "var(--color-critical)" }, { key: "in", label: t("Delivery"), color: "var(--color-info)" }]} />
      <div className="grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <ul className="-mx-2">
          {materials.map((m) => {
            const day = hover?.id === m.id ? hover.day : null;
            return (
              <li key={m.id}>
                <button type="button" aria-pressed={current?.id === m.id} onClick={() => setChosen(m.id)} className={cn("grid w-full grid-cols-[minmax(0,7rem)_minmax(0,1fr)_6.25rem] items-center gap-3 rounded-lg px-2 py-2 text-left sm:grid-cols-[minmax(0,10.5rem)_minmax(0,1fr)_7rem]", current?.id === m.id ? "bg-sage-soft" : "hover:bg-sage-soft/60")}>
                  <span className={cn("truncate text-[13px]", current?.id === m.id && "font-semibold")}>{m.name}</span>
                  <Skyline m={m} at={day} onPick={(d) => setHover(d === null ? null : { id: m.id, day: d })} />
                  <span className="text-right text-[13px] tabular-nums">
                    {day !== null ? <><span className="block font-semibold">{formatQty(Math.round(m.levels[day] * 10) / 10, m.unit)}</span><span className="block text-xs text-ink-3">{formatDay(addDays(day))}</span></>
                      : <span className={m.stockout ? "font-semibold text-bad" : m.below_min ? "text-warn" : "text-ink-3"}>{outcome(m)}</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {current && <Detail m={current} days={days} />}
      </div>
    </ChartCard>
  );
}

const WHAT: Record<ForecastEvent["kind"], string> = { batch: t("Batch start"), delivery: t("Delivery"), expiry: t("Lot expires") };

function Detail({ m, days }: { m: MaterialForecast; days: number }) {
  const order = m.order;
  return (
    <aside aria-live="polite" className="self-start rounded-xl bg-sage-soft p-5 lg:sticky lg:top-44">
      <h3 className="text-[17px] font-semibold">{m.name}</h3>
      <p className="mt-1 text-ink-2">
        {m.stockout ? t("{0} usable today. Production will be short of {1} within {2} days.", formatQty(m.usable, m.unit), formatQty(Math.round(m.missing * 10) / 10, m.unit), days)
          : m.below_min ? t("{0} usable today. The stock goes below {1} on {2}.", formatQty(m.usable, m.unit), formatQty(m.min_stock, m.unit), formatDate(m.below_min))
          : t("{0} usable today. The stock stays above {1} for {2} days.", formatQty(m.usable, m.unit), formatQty(m.min_stock, m.unit), days)}
      </p>
      {!m.enough_history && <p className="mt-2 text-[13px] text-ink-3">{t("Too few movements to know the usual pace: only planned batches are counted.")}</p>}
      {m.events.length > 0 && (
        <ul className="mt-4 space-y-1.5 border-t border-line pt-4 text-[13px]">
          {m.events.map((e, i) => <li key={i} className="flex gap-3"><span className="w-14 shrink-0 text-ink-3 tabular-nums">{formatDay(e.day)}</span><span className="min-w-0 flex-1 truncate">{WHAT[e.kind]}{" "}<span className="font-medium tabular-nums">{e.label}</span></span>{e.quantity !== 0 && <span className={cn("tabular-nums", e.quantity > 0 ? "text-good" : "text-ink-2")}>{e.quantity > 0 ? "+" : "−"}{formatNumber(Math.abs(e.quantity), 1)}{" "}{m.unit}</span>}</li>)}
        </ul>
      )}
      {order && (
        <div className="mt-4 border-t border-line pt-4">
          <p className="font-medium">{t("Order {0} before {1}", formatQty(order.quantity, m.unit), formatDate(order.before))}</p>
          <p className="mt-0.5 text-[13px] text-ink-2">{t("About {0}. {1} delivers in {2} days.", formatMoney(order.cost), m.supplier_name ?? "–", m.lead_time_days)}</p>
          <Link href="/automation?agent=purchasing" className={cn(buttonVariants({ variant: "primary", size: "sm" }), "mt-3")}>{t("See the purchasing agent")}</Link>
        </div>
      )}
      <Link href={`/inventory?material=${m.id}`} className="mt-4 inline-block text-[13px] font-medium text-emerald hover:underline">{t("Open the material")}</Link>
    </aside>
  );
}
