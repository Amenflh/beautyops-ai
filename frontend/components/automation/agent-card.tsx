"use client";

import { motion } from "motion/react";
import { Check, LoaderCircle, Play, TriangleAlert } from "lucide-react";
import { Hint, Select } from "@/components/ui/primitives";
import { TiltCard } from "@/components/ui/tilt-card";
import { cn, formatNumber, timeAgo } from "@/lib/utils";
import { t } from "@/lib/i18n";
import type { Agent } from "@/types/planning";
import { AGENTS, EVERY } from "./agents";

export function AgentCard({ agent, admin, state, selected, onSelect, onRun, onChange }: {
  agent: Agent; admin: boolean; state: "idle" | "waiting" | "working"; selected: boolean; onSelect: () => void; onRun: () => void; onChange: (next: { enabled: boolean; interval_minutes: number }) => void;
}) {
  const { name, job, icon: Icon } = AGENTS[agent.key];
  const run = agent.last_run, busy = state !== "idle";
  const locked = admin ? undefined : t("Only an administrator changes the schedule");
  return (
    <TiltCard className={cn("flex flex-col", selected && "border-emerald ring-1 ring-emerald")}>
      <div className="flex items-start gap-3 px-4 pt-4">
        <span className={cn("relative grid size-10 shrink-0 place-items-center rounded-xl", agent.enabled || busy ? "bg-sage text-emerald-deep" : "bg-track text-ink-3")}>
          {state === "working" && <span aria-hidden className="absolute inset-0 rounded-xl bg-chart-1/50 motion-safe:animate-ping" />}
          <Icon className="relative size-5" strokeWidth={1.8} />
        </span>
        <button type="button" aria-pressed={selected} onClick={onSelect} className="min-w-0 flex-1 rounded text-left"><span className="block font-semibold">{name}</span><span className="block text-[13px] text-ink-3">{t(agent.pending === 1 ? "{0} proposal" : "{0} proposals", agent.pending)}</span></button>
        <Hint text={t("Run now")}><button type="button" aria-label={t("Run the agent {0}", name)} disabled={busy} onClick={onRun} className="grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-track disabled:opacity-50">{state === "working" ? <LoaderCircle className="size-4 animate-spin" /> : <Play className="size-4" />}</button></Hint>
      </div>
      <p className="px-4 pt-2.5 text-[13px] text-ink-2">{job}</p>
      <div className="min-h-[5.75rem] px-4 pt-3 pb-3 text-[13px]" aria-live="polite">
        {state === "working" ? <p className="flex items-center gap-2 text-ink-2"><LoaderCircle className="size-3.5 animate-spin" />{t("Reading the records…")}</p>
          : state === "waiting" ? <p className="text-ink-3">{t("Next in line")}</p>
          : !run ? <p className="text-ink-3">{t("Not run yet")}</p>
          : !run.ok ? <p className="flex gap-2 text-bad"><TriangleAlert className="mt-0.5 size-3.5 shrink-0" />{t("The last run failed. The detail is in the server log.")}</p> : (
            <ol key={run.id} className="space-y-1">
              {run.trace.map((s, i) => (
                <motion.li key={s.text} className="flex items-start gap-2" initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.18, duration: 0.25 }}>
                  <Check className="mt-0.5 size-3.5 shrink-0 text-good" /><span className="text-ink-2"><span className="font-semibold text-ink tabular-nums">{formatNumber(s.count)}</span>{" "}{s.text}</span>
                </motion.li>
              ))}
            </ol>
          )}
      </div>
      <div className="mt-auto flex items-center gap-2 border-t border-line px-4 py-2.5 text-[13px]">
        <button type="button" role="switch" aria-checked={agent.enabled} aria-label={t("Automatic runs of {0}", name)} title={locked} disabled={!admin} onClick={() => onChange({ enabled: !agent.enabled, interval_minutes: agent.interval_minutes })}
          className={cn("relative h-5 w-9 shrink-0 rounded-full transition-colors disabled:opacity-60", agent.enabled ? "bg-emerald" : "bg-idle")}><span className={cn("absolute top-0.5 left-0.5 size-4 rounded-full bg-white shadow transition-transform", agent.enabled && "translate-x-4")} /></button>
        {admin && agent.enabled ? (
          <Select aria-label={t("Pace of {0}", name)} className="h-7 w-auto border-0 bg-transparent px-1 pr-7 text-[13px] shadow-none" value={agent.interval_minutes} onChange={(e) => onChange({ enabled: true, interval_minutes: Number(e.target.value) })}>{EVERY.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</Select>
        ) : <span className="text-ink-2">{agent.enabled ? EVERY.find((o) => o.value === agent.interval_minutes)?.label : t("Manual only")}</span>}
        <span className="ml-auto text-right text-ink-3">{agent.last_run_at && timeAgo(agent.last_run_at)}</span>
      </div>
    </TiltCard>
  );
}
