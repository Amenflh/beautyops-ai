"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown, Copy, Mail, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { SEVERITY_DOT } from "@/components/dashboard/insights";
import { Button, buttonVariants } from "@/components/ui/button";
import { Badge, Input } from "@/components/ui/primitives";
import { useSend } from "@/hooks/use-api";
import { t } from "@/lib/i18n";
import { cn, formatDateTime, formatMoney, timeAgo } from "@/lib/utils";
import { api } from "@/services/api";
import type { AgentRun, Proposal } from "@/types/planning";
import { AGENTS } from "./agents";

const SEVERITY = { critical: t("Critical"), high: t("High"), medium: t("Medium") };
const APPROVE: Record<string, string> = {
  create_order: t("Approve and record the deliveries"), reschedule: t("Approve and move the batch"), second_reading: t("Approve and create the inspection"),
  follow_up: t("Approve and add the action"), supplier_reminder: t("Approve the reminder"), discard_lot: t("Approve and remove the lot"),
};

function Message({ message }: { message: NonNullable<Proposal["message"]> }) {
  const copy = async () => { await navigator.clipboard.writeText(`${message.subject}\n\n${message.body}`); toast.success(t("Message copied")); };
  return (
    <div className="mt-3 rounded-lg border border-line bg-canvas p-4">
      <p className="text-[13px] text-ink-3">{t("To:")}{" "}{message.to}</p>
      <p className="mt-1 font-medium">{message.subject}</p>
      <p className="mt-2 whitespace-pre-line text-ink-2">{message.body}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => void copy()}><Copy />{t("Copy")}</Button>
        <a href={`mailto:${message.to}?subject=${encodeURIComponent(message.subject)}&body=${encodeURIComponent(message.body)}`} className={buttonVariants({ variant: "outline", size: "sm" })}><Mail />{t("Open in my mailbox")}</a>
      </div>
    </div>
  );
}

export function ProposalItem({ p, open, onToggle }: { p: Proposal; open: boolean; onToggle: () => void }) {
  const [refusing, setRefusing] = useState(false);
  const [note, setNote] = useState("");
  const approve = useSend<void, Proposal>(() => api(`/automation/proposals/${p.id}/approve`, { method: "POST" }), t("Approved: {0}", p.title));
  const refuse = useSend<void, Proposal>(() => api(`/automation/proposals/${p.id}/reject`, { method: "POST", body: { note } }), t("Refused. The agent will not repeat it for 7 days."));
  const busy = approve.isPending || refuse.isPending;
  const { name, icon: Icon } = AGENTS[p.agent];
  return (
    <motion.li layout="position" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 60, transition: { duration: 0.25 } }} transition={{ duration: 0.3 }} className="border-t border-line-2 first:border-0">
      <button type="button" aria-expanded={open} onClick={onToggle} className="flex w-full items-start gap-3 px-5 py-3.5 text-left hover:bg-sage-soft/60">
        <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", SEVERITY_DOT[p.severity])}><span className="sr-only">{SEVERITY[p.severity]}</span></span>
        <span className="min-w-0 flex-1"><span className="block font-medium">{p.title}</span><span className={cn("block text-[13px] text-ink-3", !open && "line-clamp-1")}>{p.reason}</span></span>
        {p.value !== null && <span className="hidden font-medium whitespace-nowrap tabular-nums sm:block">{formatMoney(p.value)}</span>}
        <span className="hidden items-center gap-1.5 text-[13px] whitespace-nowrap text-ink-3 md:flex"><Icon className="size-3.5" />{name}</span>
        <ChevronDown className={cn("mt-0.5 size-4 shrink-0 text-ink-3 transition-transform", open && "rotate-180")} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden">
            <div className="pr-5 pb-5 pl-10">
              {p.lines.length > 0 && <ul className="list-disc space-y-1 pl-4 marker:text-ink-3">{p.lines.map((l) => <li key={l}>{l}</li>)}</ul>}
              {p.message && <Message message={p.message} />}
              <p className="mt-3 max-w-[75ch]"><span className="font-medium">{t("If you approve:")}</span>{" "}<span className="text-ink-2">{p.effect}</span></p>
              <div className="mt-3 flex flex-wrap gap-1.5">{p.evidence.map((e) => <Link key={e.href} href={e.href} className="rounded-md bg-sage px-2 py-0.5 text-xs font-medium text-emerald-deep tabular-nums hover:bg-sage-2">{e.label}</Link>)}</div>
              {refusing ? (
                <form className="mt-4 flex max-w-xl flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); refuse.mutate(); }}>
                  <Input autoFocus aria-label={t("Reason (optional)")} placeholder={t("Reason (optional)")} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} className="flex-1 basis-56" />
                  <Button type="submit" variant="danger" loading={refuse.isPending}>{t("Refuse")}</Button><Button variant="ghost" onClick={() => setRefusing(false)}>{t("Cancel")}</Button>
                </form>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2"><Button loading={approve.isPending} disabled={busy} onClick={() => approve.mutate()}><Check />{APPROVE[p.kind] ?? t("Approve")}</Button><Button variant="outline" disabled={busy} onClick={() => setRefusing(true)}><X />{t("Refuse")}</Button></div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  );
}

const DECISION = { approved: ["good", t("Approved")], rejected: ["bad", t("Refused")], outdated: ["neutral", t("No longer needed")], pending: ["warn", t("Pending")] } as const;

export function Decisions({ items }: { items: Proposal[] }) {
  return (
    <ul className="px-2 pb-3">
      {items.map((p) => (
        <li key={p.id} className="flex items-start gap-3 rounded-lg px-3 py-2.5">
          <Badge tone={DECISION[p.status][0]} className="mt-0.5">{DECISION[p.status][1]}</Badge>
          <span className="min-w-0 flex-1"><span className="block font-medium">{p.title}</span>{p.note && <span className="block text-[13px] text-ink-2">{p.note}</span>}<span className="block text-[13px] text-ink-3">{p.decided_by ?? AGENTS[p.agent].name}{p.decided_at && `, ${timeAgo(p.decided_at)}`}</span></span>
        </li>
      ))}
    </ul>
  );
}

export function Runs({ items }: { items: AgentRun[] }) {
  return (
    <div className="thin-scroll overflow-x-auto px-5 pb-4">
      <table className="w-full text-[13px]">
        <thead><tr className="text-left text-ink-3">{[t("Agent"), t("Started"), t("By"), t("Records read"), t("New proposals"), t("Duration")].map((h, i) => <th key={h} scope="col" className={cn("border-b border-line py-2 pr-4 font-medium whitespace-nowrap", i > 2 && "text-right")}>{h}</th>)}</tr></thead>
        <tbody>{items.map((r) => (
          <tr key={r.id} className="border-b border-line-2 last:border-0">
            <td className="py-2 pr-4 font-medium whitespace-nowrap">{AGENTS[r.agent].name}{!r.ok && <Badge tone="bad" className="ml-2">{t("Run failed")}</Badge>}</td>
            <td className="py-2 pr-4 whitespace-nowrap tabular-nums">{formatDateTime(r.started_at)}</td><td className="py-2 pr-4 whitespace-nowrap">{r.by ?? t("Schedule")}</td>
            <td className="py-2 pr-4 text-right tabular-nums">{r.checked}</td><td className="py-2 pr-4 text-right tabular-nums">{r.created}</td><td className="py-2 text-right whitespace-nowrap tabular-nums">{r.ms}{" ms"}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
