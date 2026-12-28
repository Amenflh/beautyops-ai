"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { useStill } from "@/hooks/use-api";
import { t } from "@/lib/i18n";
import { cn, formatNumber, formatQty, label } from "@/lib/utils";
import type { Recall } from "@/types/planning";

const NODE = "flex w-full items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3.5 py-2.5 text-left";
const FADE = "transition-opacity duration-200";

interface Wire { from: number; to: number; bad: boolean; on: boolean }

/** Links between two columns. Both columns share the height equally, so a node sits at (index + 0.5) / count. */
function Wires({ wires, still, delay }: { wires: Wire[]; still: boolean; delay: number }) {
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="hidden size-full lg:block" aria-hidden>
      {wires.map((w, i) => (
        <motion.path key={i} d={`M0 ${w.from} C 50 ${w.from}, 50 ${w.to}, 100 ${w.to}`} fill="none" strokeWidth={w.bad ? 3.5 : 2} strokeLinecap="round" vectorEffect="non-scaling-stroke"
          className={w.bad ? "stroke-bad" : "stroke-edge"} initial={still ? false : { pathLength: 0 }} animate={{ pathLength: 1, opacity: w.on ? 1 : 0.15 }}
          transition={{ pathLength: { delay: delay + i * 0.06, duration: 0.45, ease: "easeOut" }, opacity: { duration: 0.2 } }} />
      ))}
    </svg>
  );
}

const middle = (index: number, count: number) => ((index + 0.5) / count) * 100;

/** How far one lot has travelled: the lot, the batches made with it, the clients who received them. */
export function Spread({ recall, client, onClient }: { recall: Recall; client: string | null; onClient: (name: string | null) => void }) {
  const still = useStill();
  const { lot, batches, clients } = recall;
  return (
    <div className="grid gap-3 px-5 pb-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(3rem,0.35fr)_minmax(0,1.35fr)_minmax(3rem,0.35fr)_minmax(0,0.9fr)] lg:gap-0">
      <div className="flex flex-col justify-center">
        <div className="rounded-xl bg-navy px-5 py-4 text-white">
          <p className="text-lg font-semibold tabular-nums">{lot.lot_number}</p>
          <p className="text-[#c3cad5]">{lot.material}</p>
          <p className="mt-2 text-[13px] text-[#c3cad5]">{lot.supplier ?? t("No supplier")}</p>
        </div>
      </div>
      <Wires key={`a${lot.id}`} still={still} delay={0.05} wires={batches.map((b, i) => ({ from: 50, to: middle(i, batches.length), bad: b.released, on: !client || b.client === client }))} />
      <ul className="grid auto-rows-fr gap-2" aria-label={t("Batches")}>
        {batches.map((b) => (
          <li key={b.id} className={cn("flex items-center", FADE, client && b.client !== client && "opacity-35")}>
            <Link href={`/production/${b.id}?tab=traceability`} className={cn(NODE, "hover:border-emerald", b.released && "border-bad/50")}>
              <span className="min-w-0"><span className="block font-medium tabular-nums">{b.batch_number}</span><span className="block truncate text-[13px] text-ink-3">{b.product.name}</span></span>
              <span className="shrink-0 text-right"><span className={cn("block text-[13px] font-medium", b.released ? "text-bad" : "text-ink-2")}>{b.released ? t("Released") : t("Still on site")}</span><span className="block text-[13px] text-ink-3 tabular-nums">{t("{0} units", formatNumber(b.units))}</span></span>
            </Link>
          </li>
        ))}
      </ul>
      <Wires key={`b${lot.id}`} still={still} delay={0.45} wires={batches.flatMap((b, i) => (b.released ? [{ from: middle(i, batches.length), to: middle(clients.findIndex((c) => c.name === b.client), clients.length), bad: true, on: !client || b.client === client }] : []))} />
      <ul className="grid auto-rows-fr gap-2" aria-label={t("Clients")}>
        {clients.map((c) => (
          <li key={c.name} className={cn("flex items-center", FADE, client && c.name !== client && "opacity-35")}>
            <button type="button" aria-pressed={client === c.name} onClick={() => onClient(client === c.name ? null : c.name)} className={cn(NODE, "border-bad/50 hover:border-emerald", client === c.name && "border-emerald ring-1 ring-emerald")}>
              <span className="min-w-0"><span className="block font-medium">{c.name}</span><span className="block text-[13px] text-ink-3 tabular-nums">{t("{0} units", formatNumber(c.units))}</span></span>
            </button>
          </li>
        ))}
        {!clients.length && <li className="flex items-center"><p className="w-full rounded-lg bg-good-soft px-3.5 py-2.5 text-good">{t("No client has received these batches.")}</p></li>}
      </ul>
    </div>
  );
}

/** What to do, in order. Each line comes from the records of this lot. */
export function Actions({ recall }: { recall: Recall }) {
  const { lot, clients, kpis: k } = recall;
  const link = "font-medium text-emerald hover:underline";
  const steps = [
    lot.remaining > 0 && lot.status === "released" && { key: "stock", text: t("Quarantine the {0} left of this lot.", formatQty(lot.remaining, lot.unit)), more: <Link className={link} href={`/inventory?material=${lot.material_id}`}>{t("Open the material")}</Link> },
    lot.remaining > 0 && lot.status !== "released" && { key: "stock", text: t("The {0} left cannot be used: the lot is marked {1}.", formatQty(lot.remaining, lot.unit), label(lot.status).toLowerCase()), more: null },
    k.held_batches > 0 && { key: "held", text: t("Hold the {0} batches still on site ({1} units).", k.held_batches, formatNumber(k.held_units)), more: null },
    clients.length > 0 && { key: "clients", text: t("Inform {0}: {1} units to take back.", clients.map((c) => c.name).join(", "), formatNumber(k.released_units)), more: null },
    { key: "supplier", text: lot.supplier ? t("Ask {0} for an analysis of the lot.", lot.supplier) : t("Ask the supplier for an analysis of the lot."), more: lot.certificate_ref ? <span className="text-ink-3">{t("Certificate {0}", lot.certificate_ref)}</span> : null },
  ].filter((s) => !!s);
  return (
    <ol className="space-y-3 px-5 pb-5">
      {steps.map((s, i) => <li key={s.key} className="flex gap-3"><span className="grid size-6 shrink-0 place-items-center rounded-full bg-sage text-[13px] font-semibold text-emerald-deep tabular-nums">{i + 1}</span><span className="min-w-0 pt-0.5">{s.text}{s.more && <span className="no-print block text-[13px]">{s.more}</span>}</span></li>)}
    </ol>
  );
}
