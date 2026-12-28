"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Check, CircleAlert, QrCode, Sparkles } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { ActivityList } from "@/components/dashboard/panels";
import { Documents } from "@/components/production/documents";
import { Traceability } from "@/components/production/traceability";
import { InspectionList, NCList, QualityActions } from "@/components/quality/lists";
import { Button } from "@/components/ui/button";
import { FormDialog, numberField } from "@/components/ui/form-dialog";
import { TabPanel, Tabs } from "@/components/ui/overlay";
import { Avatar, Card, CardHeader, Code, EmptyState, ErrorState, Facts, PageHeader, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/table";
import { useGet, useSend } from "@/hooks/use-api";
import { useUrlState } from "@/hooks/use-url-state";
import { cn, formatDate, formatDateTime, formatNumber, formatQty, label } from "@/lib/utils";
import { api } from "@/services/api";
import type { BatchDetail, BatchStatus, Step } from "@/types";
import { t } from "@/lib/i18n";

const blockSchema = z.object({ delay_cause: z.enum(["material_shortage", "quality_deviation", "equipment", "planning"]), reason: z.string().trim().min(5, t("Explain why the batch stops")) });
const VERB: Partial<Record<BatchStatus, string>> = { planned: t("Confirm the plan"), in_progress: t("Start production"), quality_check: t("Send to the laboratory"), completed: t("Release the batch"), draft: t("Back to draft") };

function StepLine({ steps }: { steps: Step[] }) {
  return (
    <ol className="grid gap-4 md:grid-cols-5 md:gap-0">
      {steps.map((s, i) => (
        <li key={s.id} className="relative flex gap-3 md:block md:pr-4">
          {i < steps.length - 1 && <span className={cn("absolute top-9 -bottom-4 left-4 w-1 rounded-full md:top-3.5 md:right-0 md:bottom-auto md:left-9 md:h-1.5 md:w-auto", s.status === "done" ? "bg-chart-1" : "bg-track")} />}
          <span className={cn("relative grid size-9 shrink-0 place-items-center rounded-full text-[13px] font-semibold", s.status === "done" ? "bg-chart-1 text-white" : s.status === "in_progress" ? "bg-surface text-emerald ring-2 ring-emerald" : s.status === "blocked" ? "bg-bad text-white" : "bg-track text-ink-2")}>
            {s.status === "done" ? <Check className="size-4" /> : s.status === "blocked" ? <CircleAlert className="size-4" /> : s.sequence}
          </span>
          <span className="min-w-0 md:mt-2 md:block"><span className="block font-medium">{t(s.name)}</span><span className="block text-[13px] text-ink-3">{s.status === "done" ? formatDateTime(s.completed_at) : s.status === "in_progress" ? t("Started {0}", formatDateTime(s.started_at)) : label(s.status)}</span>{s.operator && s.status !== "pending" && <span className="block text-[13px] text-ink-3">{s.operator.full_name}</span>}</span>
        </li>
      ))}
    </ol>
  );
}

export default function BatchPage() {
  const { id } = useParams<{ id: string }>();
  const url = useUrlState();
  const [dialog, setDialog] = useState<"block" | "release" | null>(null);
  const query = useGet<BatchDetail>(`/production/batches/${id}`, undefined, { live: 10_000 });
  const move = useSend((body: { status: BatchStatus } & Record<string, unknown>) => api(`/production/batches/${id}/transition`, { method: "POST", body }), t("Batch updated"));
  const advance = useSend(() => api(`/production/batches/${id}/advance`, { method: "POST" }), t("Step completed"));
  if (query.isError) return <Card><ErrorState error={query.error} retry={() => query.refetch()} /></Card>;
  const b = query.data;
  if (!b) return <div className="space-y-5"><Skeleton className="h-16" /><Skeleton className="h-40" /><Skeleton className="h-96" /></div>;
  const releaseSchema = z.object({ actual_quantity: numberField(1).refine((v) => v <= b.planned_quantity * 1.1, t("At most {0}", formatNumber(b.planned_quantity * 1.1))) });
  const next = b.allowed_transitions.filter((s) => s !== "blocked" && !(b.status === "in_progress" && s === "quality_check" && b.steps.some((x) => x.status !== "done")));
  const people = new Map([b.operator, ...b.steps.map((s) => s.operator), ...b.inspections.flatMap((i) => [i.inspector, i.validated_by])].filter((u) => u !== null).map((u) => [u.id, u]));
  return (
    <>
      <PageHeader title={b.batch_number} description={<span className="flex flex-wrap items-center gap-2"><Link href={`/products/${b.product.id}`} className="font-medium text-emerald hover:underline">{b.product.name}</Link>{" "}{t("for")}{" "}{b.product.client_brand} <StatusBadge status={b.status} />{b.days_late > 0 && <span className="text-bad">{b.days_late}{" "}{t("d late")}</span>}</span>}>
        <Button asChild variant="ghost"><Link href={`/ai-copilot?q=${encodeURIComponent(`Show the complete traceability of batch ${b.batch_number}.`)}`}><Sparkles />{t("Ask the copilot")}</Link></Button>
        <Button asChild variant="outline"><Link href={`/production/${b.id}/label`}><QrCode />{t("Label")}</Link></Button>
        {b.allowed_transitions.includes("blocked") && <Button variant="outline" onClick={() => setDialog("block")}>{t("Block")}</Button>}
        {b.status === "in_progress" && <Button loading={advance.isPending} onClick={() => advance.mutate()}>{t("Complete")}{" "}{b.current_step?.toLowerCase() ?? "step"}</Button>}
        {next.map((s) => <Button key={s} variant={s === "draft" ? "outline" : "primary"} loading={move.isPending} onClick={() => (s === "completed" ? setDialog("release") : move.mutate({ status: s }))}>{b.status === "blocked" ? t("Lift the block") : (VERB[s] ?? label(s))}</Button>)}
      </PageHeader>
      {b.status === "blocked" && <section className="mb-5 rounded-xl bg-bad-soft px-5 py-4"><h2 className="font-semibold text-bad">{t("Blocked since")}{" "}{formatDate(b.blocked_at)}: {label(b.delay_cause).toLowerCase()}</h2><p className="mt-1">{b.block_reason}</p></section>}
      {b.shortages.length > 0 && <section className="mb-5 rounded-xl bg-warn-soft px-5 py-4"><h2 className="font-semibold text-warn">{t("Not enough stock to start")}</h2><ul className="mt-1">{b.shortages.map((s) => <li key={s.material_id}><Link href={`/inventory?material=${s.material_id}`} className="font-medium hover:underline">{s.name}</Link>{t(": needs")}{" "}{formatQty(s.needed, s.unit)}, {formatQty(s.available, s.unit)}{" "}{t("usable")}</li>)}</ul></section>}
      <Tabs value={url.get("tab") || "overview"} onChange={(tab) => url.set({ tab: tab === "overview" ? null : tab })} tabs={[{ value: "overview", label: t("Overview") }, { value: "traceability", label: t("Traceability") }, { value: "materials", label: t("Ingredients and lots"), count: b.materials.length }, { value: "quality", label: t("Quality"), count: b.inspections.length }, { value: "documents", label: t("Documents"), count: b.documents.length }, { value: "activity", label: t("Activity") }]}>
        <TabPanel value="overview" className="space-y-5">
          <Card className="px-5 py-5"><StepLine steps={b.steps} /></Card>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card className="p-5"><Facts className="sm:grid-cols-3" items={[[t("Order"), b.order_number], [t("Formula"), t("Version {0}", b.formulation_version)], [t("Line"), b.production_line ? t(b.production_line) : null], [t("Planned units"), formatNumber(b.planned_quantity)], [t("Units produced"), formatNumber(b.actual_quantity)], [t("Client due date"), formatDate(b.due_date)], [t("Planned"), t("{0} to {1}", formatDate(b.planned_start), formatDate(b.planned_end))], [t("Started"), formatDateTime(b.started_at)], [t("Completed"), formatDateTime(b.completed_at)]]} /></Card>
            <Card><CardHeader title={t("People on this batch")} /><ul className="space-y-2.5 px-5 pb-5">{[...people.values()].map((u) => <li key={u.id} className="flex items-center gap-3"><Avatar name={u.full_name} /><span><span className="block font-medium">{u.full_name}</span><span className="text-[13px] text-ink-3">{u.job_title}</span></span></li>)}{!people.size && <li className="text-ink-3">{t("Nobody assigned yet")}</li>}</ul></Card>
          </div>
        </TabPanel>
        <TabPanel value="traceability"><Traceability batchId={b.id} /></TabPanel>
        <TabPanel value="materials"><Card className="overflow-hidden [&_thead_tr]:border-t-0"><DataTable rows={b.materials} rowKey={(m) => m.id} columns={[
          { key: "m", header: t("Ingredient"), cell: (m) => <Link href={`/inventory?material=${m.material.id}`} className="font-medium hover:text-emerald hover:underline">{m.material.name}</Link> },
          { key: "l", header: t("Lot"), cell: (m) => m.lot ? <><Code>{m.lot.lot_number}</Code><span className="block text-[13px] text-ink-3">{m.lot.supplier?.name}</span></> : <span className="text-ink-3">{t("Assigned at the start")}</span> },
          { key: "e", header: t("Expiry"), cell: (m) => formatDate(m.lot?.expiry_date) }, { key: "p", header: t("Planned"), align: "right", cell: (m) => formatQty(m.quantity_planned, m.material.unit) }, { key: "c", header: t("Consumed"), align: "right", cell: (m) => <span className="font-medium">{formatQty(m.quantity_consumed, m.material.unit)}</span> },
        ]} /></Card></TabPanel>
        <TabPanel value="quality" className="space-y-5">
          <div className="flex justify-end"><QualityActions batchId={b.id} batches={[b]} /></div>
          <Card><CardHeader title={t("Inspections")} /><InspectionList rows={b.inspections} /></Card>
          <Card><CardHeader title={t("Non-conformities")} /><NCList rows={b.non_conformities} /></Card>
        </TabPanel>
        <TabPanel value="documents"><Card className="p-5"><Documents docs={b.documents} parent={{ batch_id: b.id }} /></Card></TabPanel>
        <TabPanel value="activity"><Card className="p-3">{b.activity.length ? <ActivityList items={b.activity} /> : <EmptyState title={t("No activity yet")} />}</Card></TabPanel>
      </Tabs>
      <FormDialog open={dialog === "block"} onClose={() => setDialog(null)} title={t("Block {0}", b.batch_number)} submitLabel={t("Block the batch")} danger schema={blockSchema} defaults={{ delay_cause: "equipment", reason: "" }} fields={[{ name: "delay_cause", label: t("Cause"), type: "select", full: true, options: ["material_shortage", "quality_deviation", "equipment", "planning"].map((c) => ({ value: c, label: label(c) })) }, { name: "reason", label: t("What happened"), type: "textarea" }]} onSubmit={(v) => move.mutateAsync({ status: "blocked", ...v })} />
      <FormDialog open={dialog === "release"} onClose={() => setDialog(null)} title={t("Release {0}", b.batch_number)} description={t("All inspections must have passed.")} submitLabel={t("Release the batch")} schema={releaseSchema} defaults={{ actual_quantity: b.planned_quantity }} fields={[{ name: "actual_quantity", label: t("Units produced"), type: "number", full: true }]} onSubmit={(v) => move.mutateAsync({ status: "completed", ...v })} />
    </>
  );
}
