"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormDialog, numberField, optionalNumber } from "@/components/ui/form-dialog";
import { Sheet } from "@/components/ui/overlay";
import { Badge, Code, EmptyState, ErrorState, Facts, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/table";
import { useGet, useSend } from "@/hooks/use-api";
import { addDays, cn, daysUntil, formatDate, formatDateTime, formatNumber, label, toneOf } from "@/lib/utils";
import { api } from "@/services/api";
import type { Batch, CorrectiveAction, Inspection, NonConformity } from "@/types";
import { t } from "@/lib/i18n";

const options = (values: string[]) => values.map((value) => ({ value, label: label(value) }));
export const TESTS = ["physicochemical", "microbiology", "organoleptic", "packaging", "stability"];
export const NC_CATEGORIES = ["out_of_spec", "contamination", "packaging", "documentation", "raw_material", "process"];
export const rangeText = (i: Inspection) => i.expected_min === null && i.expected_max === null ? t("No range set") : i.expected_min === null ? t("up to {0} {1}", i.expected_max, t(i.unit)) : i.expected_max === null ? t("from {0} {1}", i.expected_min, t(i.unit)) : t("{0} to {1} {2}", i.expected_min, i.expected_max, t(i.unit));

export const inspectionColumns = [
  { key: "r", header: t("Inspection"), sort: "reference", cell: (i: Inspection) => <><Code>{i.reference}</Code><span className="block text-[13px] text-ink-3">{formatDate(i.inspected_at)}</span></> },
  { key: "t", header: t("Test"), sort: "test_name", cell: (i: Inspection) => <>{t(i.test_name)}<span className="block text-[13px] text-ink-3">{label(i.test_category)}</span></> },
  { key: "b", header: t("Batch"), cell: (i: Inspection) => <><Link href={`/production/${i.batch.id}`} className="hover:text-emerald hover:underline"><Code>{i.batch.batch_number}</Code></Link><span className="block text-[13px] text-ink-3">{i.batch.product_name}</span></> },
  { key: "e", header: t("Expected"), cell: (i: Inspection) => <span className="whitespace-nowrap">{rangeText(i)}</span> },
  { key: "m", header: t("Measured"), align: "right" as const, cell: (i: Inspection) => i.measured_value === null ? "–" : <span className={cn("font-medium", i.status === "failed" && "text-bad")}>{formatNumber(i.measured_value, 2)} {t(i.unit)}</span> },
  { key: "s", header: t("Result"), sort: "status", cell: (i: Inspection) => <StatusBadge status={i.status} /> },
];
export const ncColumns = [
  { key: "r", header: t("Reference"), cell: (n: NonConformity) => <><Code>{n.reference}</Code><span className="block text-[13px] text-ink-3">{formatDate(n.detected_at)}</span></> },
  { key: "d", header: t("Description"), cell: (n: NonConformity) => <span className="line-clamp-2 min-w-52">{n.description}</span> },
  { key: "b", header: t("Batch"), cell: (n: NonConformity) => <Link href={`/production/${n.batch.id}`} className="hover:text-emerald hover:underline"><Code>{n.batch.batch_number}</Code></Link> },
  { key: "c", header: t("Category"), cell: (n: NonConformity) => label(n.category) },
  { key: "v", header: t("Severity"), sort: "severity", cell: (n: NonConformity) => <Badge tone={toneOf(n.severity)}>{label(n.severity)}</Badge> },
  { key: "a", header: t("Actions"), align: "right" as const, cell: (n: NonConformity) => n.actions.length ? t("{0} of {1} done", n.actions.filter((a) => a.status === "done").length, n.actions.length) : "–" },
  { key: "s", header: t("Status"), cell: (n: NonConformity) => <StatusBadge status={n.status} /> },
];

export function InspectionList({ rows }: { rows: Inspection[] }) {
  const [id, setId] = useState<number | null>(null);
  return <><DataTable rows={rows} rowKey={(i) => i.id} onRow={(i) => setId(i.id)} columns={inspectionColumns.filter((c) => c.key !== "b")} empty={<EmptyState title={t("No inspection yet")} />} /><InspectionSheet id={id} onClose={() => setId(null)} /></>;
}
export function NCList({ rows }: { rows: NonConformity[] }) {
  const [id, setId] = useState<number | null>(null);
  return <><DataTable rows={rows} rowKey={(n) => n.id} onRow={(n) => setId(n.id)} columns={ncColumns.filter((c) => c.key !== "b")} empty={<EmptyState title={t("No non-conformity")} />} /><NCSheet id={id} onClose={() => setId(null)} /></>;
}

/** The measured value on its expected range. Nothing is drawn when the laboratory set no range. */
function RangeGauge({ i }: { i: Inspection }) {
  if (i.measured_value === null || i.expected_min === null || i.expected_max === null || i.expected_max === i.expected_min) return null;
  const span = i.expected_max - i.expected_min, low = Math.min(i.expected_min - span * 0.5, i.measured_value - span * 0.15), high = Math.max(i.expected_max + span * 0.5, i.measured_value + span * 0.15);
  const at = (v: number) => ((v - low) / (high - low)) * 100;
  const ok = i.measured_value >= i.expected_min && i.measured_value <= i.expected_max;
  return (
    <div className="pt-8 pb-6">
      <div className="relative h-3 rounded-full bg-bad-soft">
        <div className="absolute inset-y-0 bg-range" style={{ left: `${at(i.expected_min)}%`, width: `${at(i.expected_max) - at(i.expected_min)}%` }} />
        {[i.expected_min, i.expected_max].map((v) => <span key={v} className="absolute top-4.5 -translate-x-1/2 text-[13px] text-ink-3 tabular-nums" style={{ left: `${at(v)}%` }}>{v}</span>)}
        <span className={cn("absolute -inset-y-1 w-1.5 -translate-x-1/2 rounded-full ring-2 ring-surface", ok ? "bg-good" : "bg-bad")} style={{ left: `${at(i.measured_value)}%` }} />
        <span className={cn("absolute -top-8 -translate-x-1/2 text-[15px] font-semibold whitespace-nowrap tabular-nums", ok ? "text-good" : "text-bad")} style={{ left: `clamp(24px, ${at(i.measured_value)}%, calc(100% - 24px))` }}>{formatNumber(i.measured_value, 2)} {t(i.unit)}</span>
      </div>
    </div>
  );
}

const validateSchema = z.object({ measured_value: optionalNumber, decision: z.enum(["passed", "failed", "requires_review"]), comments: z.string().trim() });

export function InspectionSheet({ id, onClose }: { id: number | null; onClose: () => void }) {
  const query = useGet<Inspection>(id ? `/quality/inspections/${id}` : null, undefined, { keep: false });
  const [dialog, setDialog] = useState<"validate" | "nc" | null>(null);
  const validate = useSend((body: object) => api(`/quality/inspections/${id}/validate`, { method: "POST", body }), t("Result recorded"));
  const i = query.data;
  const open = i && (i.status === "pending" || i.status === "requires_review");
  return (
    <Sheet open={id !== null} onOpenChange={(o) => !o && onClose()} title={i ? t(i.test_name) : t("Inspection")} description={i && t("{0} on batch {1}", i.reference, i.batch.batch_number)}>
      {query.isError ? <ErrorState error={query.error} /> : !i ? <Skeleton className="h-60" /> : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3"><StatusBadge status={i.status} /><span className="flex gap-2">{open && <Button onClick={() => setDialog("validate")}>{t("Record the result")}</Button>}{(i.status === "failed" || i.status === "requires_review") && <Button variant="outline" onClick={() => setDialog("nc")}>{t("Open a non-conformity")}</Button>}</span></div>
          <RangeGauge i={i} />
          <Facts className="sm:grid-cols-3" items={[[t("Expected"), rangeText(i)], [t("Measured"), i.measured_value === null ? null : `${formatNumber(i.measured_value, 2)} ${t(i.unit)}`], [t("Type"), label(i.test_category)], [t("Batch"), <Link key="b" className="text-emerald hover:underline" href={`/production/${i.batch.id}`}>{i.batch.batch_number}</Link>], [t("Product"), i.batch.product_name], [t("Inspector"), i.inspector?.full_name], [t("Inspected"), formatDateTime(i.inspected_at)], [t("Validated by"), i.validated_by?.full_name], [t("Validated"), formatDateTime(i.validated_at)]]} />
          {i.comments && <section><h3 className="font-semibold">{t("Comments")}</h3><p className="mt-1 whitespace-pre-line text-ink-2">{i.comments}</p></section>}
          <p className="text-[13px] text-ink-3">{t("Acceptance ranges are entered by your laboratory. The software never proposes one.")}</p>
          <FormDialog open={dialog === "validate"} onClose={() => setDialog(null)} title={t("Result of {0}", t(i.test_name))} description={t("Expected: {0}", rangeText(i))} submitLabel={t("Record the result")} schema={validateSchema} defaults={{ measured_value: i.measured_value ?? "", decision: "passed", comments: "" }}
            fields={[{ name: "measured_value", label: t("Measured value {0}", i.unit && `(${t(i.unit)})`), type: "number" }, { name: "decision", label: t("Decision"), type: "select", options: options(["passed", "failed", "requires_review"]), hint: t("Must agree with the expected range") }, { name: "comments", label: t("Comments"), type: "textarea" }]} onSubmit={(v) => validate.mutateAsync(v)} />
          <NCDialog open={dialog === "nc"} onClose={() => setDialog(null)} batchId={i.batch.id} inspectionId={i.id} defaultText={t("{0}: measured {1} {2}, expected {3}.", t(i.test_name), i.measured_value ?? "–", i.unit, rangeText(i))} />
        </div>
      )}
    </Sheet>
  );
}

const actionSchema = z.object({ description: z.string().trim().min(5, t("Describe the action")), due_date: z.string().min(1, t("Choose a date")) });
const resolveSchema = z.object({ resolution: z.string().trim().min(5, t("Describe how it was resolved")) });

export function NCSheet({ id, onClose }: { id: number | null; onClose: () => void }) {
  const query = useGet<NonConformity>(id ? `/quality/non-conformities/${id}` : null, undefined, { keep: false });
  const [dialog, setDialog] = useState<"action" | "resolve" | null>(null);
  const update = useSend((body: object) => api(`/quality/non-conformities/${id}`, { method: "PATCH", body }), t("Non-conformity updated"));
  const add = useSend((body: object) => api(`/quality/non-conformities/${id}/actions`, { method: "POST", body }), t("Action added"));
  const setAction = useSend(({ id: action, status }: { id: number; status: CorrectiveAction["status"] }) => api(`/quality/actions/${action}`, { method: "PATCH", body: { status } }), t("Action updated"));
  const n = query.data;
  const waiting = n?.actions.some((a) => a.status !== "done");
  return (
    <Sheet open={id !== null} onOpenChange={(o) => !o && onClose()} title={n?.reference ?? t("Non-conformity")} description={n && t("{0} on batch {1}", label(n.category), n.batch.batch_number)}>
      {query.isError ? <ErrorState error={query.error} /> : !n ? <Skeleton className="h-60" /> : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2"><StatusBadge status={n.status} /><Badge tone={toneOf(n.severity)}>{label(n.severity)}</Badge>
            {n.status !== "resolved" && <span className="ml-auto flex gap-2"><Button variant="outline" onClick={() => setDialog("action")}><Plus />{t("Corrective action")}</Button><Button disabled={waiting} title={waiting ? t("Finish the open actions first") : undefined} onClick={() => setDialog("resolve")}>{t("Resolve")}</Button></span>}</div>
          <p className="text-[15px]">{n.description}</p>
          <Facts className="sm:grid-cols-3" items={[[t("Batch"), <Link key="b" className="text-emerald hover:underline" href={`/production/${n.batch.id}`}>{n.batch.batch_number}</Link>], [t("Product"), n.batch.product_name], [t("Inspection"), n.inspection_reference], [t("Detected"), formatDateTime(n.detected_at)], [t("Reported by"), n.reported_by?.full_name], [t("Resolved"), formatDateTime(n.resolved_at)]]} />
          {n.resolution && <section className="rounded-xl bg-good-soft px-5 py-4"><h3 className="font-semibold text-good">{t("Resolution")}</h3><p>{n.resolution}</p></section>}
          <section><h3 className="mb-2 font-semibold">{t("Corrective actions")}</h3>
            {!n.actions.length ? <EmptyState title={t("No action yet")}>{t("Add who does what, and by when.")}</EmptyState> : <ul className="divide-y divide-line rounded-xl border border-line">{n.actions.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 px-4 py-3"><span className="min-w-48 flex-1"><span className="block">{a.description}</span><span className={cn("text-[13px]", a.status !== "done" && daysUntil(a.due_date) < 0 ? "text-bad" : "text-ink-3")}>{a.owner?.full_name ?? t("No owner")}, {a.status === "done" ? t("done {0}", formatDate(a.completed_at)) : t("due {0}", formatDate(a.due_date))}</span></span><StatusBadge status={a.status} />
                {a.status !== "done" && n.status !== "resolved" && <Button size="sm" variant="soft" disabled={setAction.isPending} onClick={() => setAction.mutate({ id: a.id, status: a.status === "open" ? "in_progress" : "done" })}>{a.status === "open" ? t("Start") : t("Mark as done")}</Button>}</li>
            ))}</ul>}
          </section>
          <FormDialog open={dialog === "action"} onClose={() => setDialog(null)} title={t("New corrective action")} submitLabel={t("Add the action")} schema={actionSchema} defaults={{ description: "", due_date: addDays(7) }} fields={[{ name: "description", label: t("Action"), type: "textarea" }, { name: "due_date", label: t("Due"), type: "date" }]} onSubmit={(v) => add.mutateAsync(v)} />
          <FormDialog open={dialog === "resolve"} onClose={() => setDialog(null)} title={t("Resolve {0}", n.reference)} submitLabel={t("Resolve")} schema={resolveSchema} defaults={{ resolution: "" }} fields={[{ name: "resolution", label: t("How it was resolved"), type: "textarea" }]} onSubmit={(v) => update.mutateAsync({ status: "resolved", ...v })} />
        </div>
      )}
    </Sheet>
  );
}

const ncSchema = z.object({ batch_id: numberField(1, t("Choose a batch")), category: z.string(), severity: z.enum(["minor", "major", "critical"]), description: z.string().trim().min(5, t("Describe the problem")) });
function NCDialog({ open, onClose, batchId, inspectionId, batches, defaultText = "" }: { open: boolean; onClose: () => void; batchId?: number; inspectionId?: number; batches?: Batch[]; defaultText?: string }) {
  const create = useSend((body: object) => api("/quality/non-conformities", { method: "POST", body }), t("Non-conformity opened"));
  return <FormDialog open={open} onClose={onClose} title={t("New non-conformity")} submitLabel={t("Open it")} schema={ncSchema} defaults={{ batch_id: batchId ?? "", category: "out_of_spec", severity: "major", description: defaultText }}
    fields={[...(batches ? [batchField(batches)] : []), { name: "category", label: t("Category"), type: "select", options: options(NC_CATEGORIES) }, { name: "severity", label: t("Severity"), type: "select", options: options(["minor", "major", "critical"]) }, { name: "description", label: t("What was found"), type: "textarea" }]} onSubmit={(v) => create.mutateAsync({ ...v, inspection_id: inspectionId })} />;
}
const batchField = (batches: Batch[]) => ({ name: "batch_id", label: t("Batch"), type: "select" as const, full: true, options: [{ value: "", label: t("Choose…") }, ...batches.map((b) => ({ value: b.id, label: `${b.batch_number}, ${b.product.name}` }))] });

const inspectionSchema = z.object({ batch_id: numberField(1, t("Choose a batch")), test_category: z.string(), test_name: z.string().trim().min(2, t("Name the test")), unit: z.string().trim(), expected_min: optionalNumber, expected_max: optionalNumber, comments: z.string().trim() })
  .refine((v) => v.expected_min === undefined || v.expected_max === undefined || v.expected_min <= v.expected_max, { path: ["expected_max"], message: t("Must be above the minimum") });
export function QualityActions({ batches, batchId }: { batches: Batch[]; batchId?: number }) {
  const [dialog, setDialog] = useState<"inspection" | "nc" | null>(null);
  const create = useSend((body: object) => api("/quality/inspections", { method: "POST", body }), t("Inspection created"));
  return (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => setDialog("nc")}><Plus />{t("Non-conformity")}</Button><Button onClick={() => setDialog("inspection")}><Plus />{t("Inspection")}</Button>
      <FormDialog open={dialog === "inspection"} onClose={() => setDialog(null)} title={t("New inspection")} description={t("The expected range comes from your specification.")} submitLabel={t("Create inspection")} schema={inspectionSchema} defaults={{ batch_id: batchId ?? "", test_category: "physicochemical", test_name: "", unit: "", expected_min: "", expected_max: "", comments: "" }}
        fields={[batchField(batches), { name: "test_name", label: t("Test"), placeholder: t("Density") }, { name: "test_category", label: t("Type"), type: "select", options: options(TESTS) }, { name: "expected_min", label: t("Expected minimum"), type: "number" }, { name: "expected_max", label: t("Expected maximum"), type: "number" }, { name: "unit", label: t("Unit"), placeholder: "g/mL" }, { name: "comments", label: t("Comments"), type: "textarea" }]} onSubmit={(v) => create.mutateAsync(v)} />
      <NCDialog open={dialog === "nc"} onClose={() => setDialog(null)} batches={batches} batchId={batchId} />
    </div>
  );
}
