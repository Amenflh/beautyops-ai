"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, ChevronDown, Sparkles } from "lucide-react";
import { useState } from "react";
import { Card, CardHeader, EmptyState, Segmented, Skeleton } from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import type { Risk } from "@/types";
import { t } from "@/lib/i18n";


export const SEVERITY_DOT = { critical: "bg-critical", high: "bg-caution", medium: "bg-calm" };

export function RiskItem({ risk, open, onToggle }: { risk: Risk; open: boolean; onToggle: () => void }) {
  return (
    <li className="border-t border-line-2 first:border-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-start gap-3 px-5 py-3 text-left hover:bg-sage-soft/60">
        <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", SEVERITY_DOT[risk.severity])}><span className="sr-only">{risk.severity}</span></span>
        <span className="min-w-0 flex-1"><span className="block font-medium">{risk.title}</span>{!open && <span className="line-clamp-1 text-[13px] text-ink-3">{risk.impact}</span>}</span>
        <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.2 }} className="overflow-hidden">
            <dl className="space-y-1.5 pr-5 pb-3 pl-10 text-[13px] text-ink-2">
              <div><dt className="inline font-medium text-ink">{t("Cause:")}{" "}</dt><dd className="inline">{risk.cause}</dd></div>
              <div><dt className="inline font-medium text-ink">{t("Impact:")}{" "}</dt><dd className="inline">{risk.impact}</dd></div>
              <div><dt className="inline font-medium text-ink">{t("Recommended:")}{" "}</dt><dd className="inline">{risk.action}</dd></div>
              <div className="flex flex-wrap gap-1.5 pt-1.5">{risk.evidence.map((e) => <Link key={e.href} href={e.href} className="rounded-md bg-sage px-2 py-0.5 text-xs font-medium text-emerald-deep tabular-nums hover:bg-sage-2">{e.label}</Link>)}</div>
            </dl>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

export function Insights({ risks, className }: { risks?: Risk[]; className?: string }) {
  const router = useRouter();
  const [scope, setScope] = useState<"critical" | "all">("critical");
  const critical = risks?.filter((r) => r.severity === "critical") ?? [];
  const list = scope === "critical" ? critical : (risks ?? []);
  const [open, setOpen] = useState<string | null | undefined>(undefined); // undefined: the first one
  const current = open === undefined ? list[0]?.title : open;
  return (
    <Card className={cn("flex flex-col xl:h-0 xl:min-h-full", className)}>
      <CardHeader title={t("Operational insights")} description={t("Risks found in your records by business rules")}>
        <Segmented label={t("Insights shown")} value={scope} onChange={(v) => { setScope(v); setOpen(undefined); }} options={[{ value: "critical", label: t("Critical {0}", critical.length) }, { value: "all", label: t("All {0}", risks?.length ?? "") }]} />
      </CardHeader>
      {!risks ? <div className="space-y-3 px-5 pb-5">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div> : !list.length ? <EmptyState title={t("Nothing critical right now")} className="flex-1" /> : (
        <ul className="thin-scroll max-h-[430px] min-h-0 flex-1 xl:max-h-none overflow-y-auto border-t border-line">{list.map((r) => <RiskItem key={r.title} risk={r} open={current === r.title} onToggle={() => setOpen(current === r.title ? null : r.title)} />)}</ul>
      )}
      <form className="flex items-center gap-2 border-t border-line p-3" onSubmit={(e) => {
        e.preventDefault();
        const q = String(new FormData(e.currentTarget).get("q")).trim();
        router.push(`/ai-copilot?q=${encodeURIComponent(q.length > 1 ? q : t("Analyze the current operational situation and generate an executive report identifying the main production risks, their causes and recommended actions."))}`);
      }}>
        <Sparkles className="ml-2 size-4 shrink-0 text-emerald" />
        <input name="q" aria-label={t("Ask the AI copilot")} placeholder={t("Ask the copilot, or press enter for a full report")} autoComplete="off" className="h-9 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-ink-3" />
        <button type="submit" aria-label={t("Ask")} className="grid size-9 place-items-center rounded-lg bg-emerald text-white hover:bg-emerald-deep"><ArrowRight className="size-4" /></button>
      </form>
    </Card>
  );
}
