"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ChevronRight, PackageCheck, ShieldCheck } from "lucide-react";
import { AGENTS } from "@/components/automation/agents";
import { Card, CardHeader, EmptyState, Skeleton } from "@/components/ui/primitives";
import { useGet } from "@/hooks/use-api";
import { t } from "@/lib/i18n";
import { cn, daysUntil, formatDay, formatMoney } from "@/lib/utils";
import type { Automation, Forecast } from "@/types/planning";
import { SEVERITY_DOT } from "./insights";

const DAYS = 30, SHOWN = 5;
const more = "text-[13px] font-medium whitespace-nowrap text-emerald underline-offset-4 hover:underline";
const row = "flex items-center gap-3 px-5 py-2.5 hover:bg-sage-soft/60";

/** What the agents prepared and what the forecast announces: the two things to look at before going down to the trends. */
export function Ahead() {
  const { data: work } = useGet<Automation>("/automation", undefined, { live: 30_000 });
  const { data: forecast } = useGet<Forecast>("/forecast", { days: DAYS }, { live: 60_000 });
  const short = forecast?.materials.filter((m) => m.stockout).sort((a, b) => a.stockout!.localeCompare(b.stockout!)) ?? [];
  // The most urgent proposal of each agent, then how many more it has.
  const first = work?.proposals.filter((p, i, all) => all.findIndex((x) => x.agent === p.agent) === i) ?? [];
  return (
    <div className="grid gap-5 xl:grid-cols-12">
      <Card className="xl:col-span-7">
        <CardHeader title={t("The agents propose")} description={t("Nothing changes until you approve")}>{work && <Link href="/automation" className={more}>{t(work.kpis.pending === 1 ? "{0} proposal to decide" : "{0} proposals to decide", work.kpis.pending)}</Link>}</CardHeader>
        {!work ? <Skeleton className="mx-5 mb-5 h-48" /> : !first.length ? <EmptyState icon={ShieldCheck} title={t("Nothing to decide")} /> : (
          <ul className="pb-3">
            {first.map((p) => {
              const { icon: Icon, name } = AGENTS[p.agent], others = work.proposals.filter((x) => x.agent === p.agent).length - 1;
              return (
                <li key={p.id}>
                  <Link href={`/automation?agent=${p.agent}`} className={row}>
                    <span className="relative grid size-9 shrink-0 place-items-center rounded-lg bg-sage text-emerald-deep"><Icon className="size-[18px]" strokeWidth={1.8} /><span className={cn("absolute -top-0.5 -right-0.5 size-2.5 rounded-full ring-2 ring-surface", SEVERITY_DOT[p.severity])} /></span>
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.title}</span><span className="block truncate text-[13px] text-ink-3">{name}{others > 0 && ` (${t(others === 1 ? "{0} other" : "{0} others", others)})`}</span></span>
                    {p.value !== null && <span className="font-medium whitespace-nowrap tabular-nums">{formatMoney(p.value)}</span>}
                    <ChevronRight className="size-4 shrink-0 text-ink-3" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Card className="xl:col-span-5">
        <CardHeader title={t("Next to run out")} description={t("Usable stock, over {0} days", DAYS)}>{forecast && <Link href="/forecast" className={more}>{t("All forecasts")}</Link>}</CardHeader>
        {!forecast ? <Skeleton className="mx-5 mb-5 h-48" /> : !short.length ? <EmptyState icon={PackageCheck} title={t("Every material is covered for {0} days", DAYS)} /> : (
          <ul className="pb-3">
            {short.slice(0, SHOWN).map((m) => {
              const left = Math.max(0, daysUntil(m.stockout!));
              return (
                <li key={m.id}>
                  <Link href={`/inventory?material=${m.id}`} className={cn(row, "min-h-14")}>
                    <span className="min-w-0 flex-1">
                      <span className="flex justify-between gap-3"><span className="truncate font-medium">{m.name}</span><span className={cn("text-[13px] font-medium whitespace-nowrap tabular-nums", left < 7 ? "text-bad" : "text-warn")}>{left === 0 ? t("today") : t(left === 1 ? "{0} day" : "{0} days", left)}</span></span>
                      <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-track"><motion.span className={cn("block h-full rounded-full", left < 7 ? "bg-critical" : "bg-caution")} initial={{ width: 0 }} animate={{ width: `${Math.max(2, (left / DAYS) * 100)}%` }} transition={{ duration: 0.7, ease: "easeOut" }} /></span>
                    </span>
                    <span className="w-14 text-right text-[13px] text-ink-3 tabular-nums">{formatDay(m.stockout!)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
