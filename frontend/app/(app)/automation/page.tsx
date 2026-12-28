"use client";

import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, motion } from "motion/react";
import { Play, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AgentCard } from "@/components/automation/agent-card";
import { AGENTS } from "@/components/automation/agents";
import { Decisions, ProposalItem, Runs } from "@/components/automation/proposals";
import { Purpose } from "@/components/automation/purpose";
import { KpiCell, KpiGrid } from "@/components/dashboard/kpis";
import { Button } from "@/components/ui/button";
import { TabPanel, Tabs } from "@/components/ui/overlay";
import { Card, EmptyState, ErrorState, PageHeader, Select, Skeleton } from "@/components/ui/primitives";
import { useGet, useMe, useSend } from "@/hooks/use-api";
import { useUrlState } from "@/hooks/use-url-state";
import { t } from "@/lib/i18n";
import { api } from "@/services/api";
import type { AgentKey, AgentRun, Automation } from "@/types/planning";

export default function AutomationPage() {
  const url = useUrlState();
  const client = useQueryClient();
  const query = useGet<Automation>("/automation", undefined, { live: 15_000 });
  const { data: me } = useMe();
  const [queue, setQueue] = useState<AgentKey[]>([]); // the first one is working
  const [open, setOpen] = useState<number | null | undefined>(undefined); // undefined: the first one
  const [tab, setTab] = useState("pending");
  const configure = useSend(({ key, ...body }: { key: AgentKey; enabled: boolean; interval_minutes: number }) => api(`/automation/agents/${key}`, { method: "PUT", body }), t("Schedule saved"));
  const d = query.data, k = d?.kpis;
  const filter = url.get("agent") as AgentKey | "";
  const list = d?.proposals.filter((p) => !filter || p.agent === filter) ?? [];
  const current = open === undefined ? list[0]?.id : open;

  const run = async (keys: AgentKey[]) => {
    let created = 0;
    try {
      for (let i = 0; i < keys.length; i++) {
        setQueue(keys.slice(i));
        const done = await api<AgentRun>("/automation/run", { method: "POST", body: { agent: keys[i] } });
        created += done.created;
        await client.invalidateQueries();
      }
      toast.success(created ? t(created === 1 ? "{0} new proposal" : "{0} new proposals", created) : t("Nothing new since the last run"));
    } catch (error) {
      toast.error((error as Error).message);
    } finally {
      setQueue([]);
    }
  };

  return (
    <>
      <PageHeader title={!k ? t("Automation") : k.pending ? t(k.pending === 1 ? "{0} proposal waits for your decision" : "{0} proposals wait for your decision", k.pending) : t("The agents have nothing to report")}
        description={t("Five agents read the records and prepare the work. They change nothing until a person approves.")}>
        <Purpose />
        <Button disabled={!d || queue.length > 0} loading={queue.length > 0} onClick={() => void run(d!.agents.map((a) => a.key))}><Play />{t("Run the five agents")}</Button>
      </PageHeader>
      {query.isError && !d ? <Card><ErrorState error={query.error} retry={() => query.refetch()} /></Card> : !d || !k ? <div className="space-y-5"><Skeleton className="h-28" /><Skeleton className="h-64" /><Skeleton className="h-96" /></div> : (
        <div className="space-y-5">
          <KpiGrid>
            <KpiCell kpi={{ name: t("Waiting for a decision"), value: k.pending, note: t("{0} critical", k.critical), tone: k.critical ? "bad" : "neutral", href: "#proposals" }} />
            <KpiCell kpi={{ name: t("Orders to approve"), value: k.order_value, unit: "TND", note: t("prepared by the purchasing agent"), href: "/automation?agent=purchasing" }} />
            <KpiCell kpi={{ name: t("Proposals approved"), value: k.approved, note: t("{0} refused", k.rejected), href: "#proposals" }} />
            <KpiCell kpi={{ name: t("Approval rate"), value: k.approval_rate ?? 0, empty: k.approval_rate === null, unit: "%", note: k.approval_rate === null ? t("no decision yet") : t("of the decisions taken"), href: "#proposals" }} />
            <KpiCell kpi={{ name: t("Runs, last 7 days"), value: k.runs, note: t("by hand or on schedule"), href: "#proposals" }} />
            <KpiCell kpi={{ name: t("Records read"), value: k.checked, note: t("in 7 days"), href: "#proposals" }} />
          </KpiGrid>
          <section aria-label={t("Agents")} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6 2xl:grid-cols-5 [&>*]:lg:col-span-2 [&>*:nth-child(n+4)]:lg:col-span-3 [&>*:nth-child(n)]:2xl:col-span-1">
            {d.agents.map((a) => (
              <AgentCard key={a.key} agent={a} admin={me?.role === "admin"} selected={filter === a.key} state={queue[0] === a.key ? "working" : queue.includes(a.key) ? "waiting" : "idle"}
                onSelect={() => { url.set({ agent: filter === a.key ? null : a.key }); setOpen(undefined); setTab("pending"); }} onRun={() => void run([a.key])} onChange={(next) => configure.mutate({ key: a.key, ...next })} />
            ))}
          </section>
          <section id="proposals" className="scroll-mt-20 pt-3">
            <Tabs value={tab} onChange={setTab} tabs={[{ value: "pending", label: t("To decide"), count: list.length }, { value: "decided", label: t("Decisions"), count: d.decided.length }, { value: "runs", label: t("Runs") }]}>
              <TabPanel value="pending">
                <Card>
                  <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3">
                    <p className="flex flex-1 basis-72 items-center gap-2 text-[13px] text-ink-2"><ShieldCheck className="size-4 shrink-0 text-good" />{t("Each proposal is checked again at the moment you approve it, then logged under your name.")}</p>
                    <Select aria-label={t("Agent")} className="w-auto" value={filter} onChange={(e) => { url.set({ agent: e.target.value || null }); setOpen(undefined); }}><option value="">{t("All agents")}</option>{d.agents.map((a) => <option key={a.key} value={a.key}>{AGENTS[a.key].name}</option>)}</Select>
                  </div>
                  {list.length ? <motion.ul layout><AnimatePresence initial={false} mode="popLayout">{list.map((p) => <ProposalItem key={p.id} p={p} open={current === p.id} onToggle={() => setOpen(current === p.id ? null : p.id)} />)}</AnimatePresence></motion.ul>
                    : <EmptyState icon={ShieldCheck} title={t("Nothing to decide")}>{t("Run the agents again after a change in stock, planning or quality.")}</EmptyState>}
                </Card>
              </TabPanel>
              <TabPanel value="decided"><Card className="pt-2">{d.decided.length ? <Decisions items={d.decided} /> : <EmptyState title={t("No decision yet")} />}</Card></TabPanel>
              <TabPanel value="runs"><Card className="pt-2">{d.runs.length ? <Runs items={d.runs} /> : <EmptyState title={t("Not run yet")} />}</Card></TabPanel>
            </Tabs>
          </section>
        </div>
      )}
    </>
  );
}
