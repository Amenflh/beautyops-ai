"use client";

import Link from "next/link";
import { PackagePlus, PenLine, Scale } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormDialog, numberField, optionalText, type FieldDef } from "@/components/ui/form-dialog";
import { Sheet } from "@/components/ui/overlay";
import { Badge, Code, EmptyState, ErrorState, Facts, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/table";
import { useGet, useSend } from "@/hooks/use-api";
import { cn, daysUntil, formatDate, formatDateTime, formatMoney, formatNumber, formatQty, label } from "@/lib/utils";
import { api } from "@/services/api";
import type { Lot, LotUsage, Material, MaterialDetail, Movement, Page, Supplier } from "@/types";
import { t } from "@/lib/i18n";

const text = (min: number, name: string) => z.string().trim().min(min, t("Enter {0}", name));
export const materialSchema = z.object({
  name: text(2, t("a name")), inci_name: text(2, t("the INCI name")), category: text(2, t("a category")), min_stock: numberField(), unit_cost: numberField(),
  storage_conditions: z.string().trim().max(160), description: z.string().trim().max(2000), supplier_id: z.preprocess((v) => (v === "" || v == null ? null : Number(v)), z.number().nullable()),
});
export function materialFields(suppliers: Supplier[], categories: string[]): FieldDef[] {
  return [
    { name: "name", label: t("Name") }, { name: "inci_name", label: t("INCI name") },
    { name: "category", label: t("Category"), type: "select", options: categories.map((c) => ({ value: c, label: c })) },
    { name: "supplier_id", label: t("Main supplier"), type: "select", options: [{ value: "", label: t("None") }, ...suppliers.map((s) => ({ value: s.id, label: s.name }))] },
    { name: "min_stock", label: t("Minimum stock"), type: "number" }, { name: "unit_cost", label: t("Unit cost (TND)"), type: "number" },
    { name: "storage_conditions", label: t("Storage conditions"), full: true }, { name: "description", label: t("Description"), type: "textarea" },
  ];
}

export function useMaterialOptions() {
  const suppliers = useGet<Page<Supplier>>("/suppliers", { size: 100 });
  const categories = useGet<string[]>("/inventory/categories");
  return { suppliers: suppliers.data?.items ?? [], categories: categories.data ?? [], ready: Boolean(suppliers.data && categories.data) };
}

const receiptSchema = z.object({ lot_number: text(3, t("the lot number")), quantity: numberField(0.001), expiry_date: optionalText, certificate_ref: z.string().trim().max(64), quarantine: z.boolean() });
const movementSchema = z.object({ movement_type: z.enum(["consumption", "adjustment", "scrap"]), quantity: z.preprocess((v) => (v === "" ? undefined : Number(v)), z.number(t("Enter a quantity")).refine((v) => v !== 0, t("Enter a quantity"))), note: z.string().trim().min(3, t("Explain the movement")) })
  .refine((v) => v.movement_type === "adjustment" || v.quantity > 0, { path: ["quantity"], message: t("Only an adjustment can be negative") });

/** Level gauge: usable stock against the minimum. */
function Gauge({ m }: { m: Material }) {
  const max = Math.max(m.min_stock * 3, m.usable, 1);
  return (
    <div>
      <p className="text-[28px] leading-tight font-semibold tabular-nums">{formatNumber(m.usable, 2)} <span className="text-base font-medium text-ink-3">{m.unit}{" "}{t("usable")}</span></p>
      <div className="relative mt-3 h-3 rounded-full bg-track">
        <div className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-500" style={{ width: `${(m.usable / max) * 100}%`, background: m.state === "ok" ? "var(--color-chart-1)" : m.state === "low" ? "var(--color-low)" : "var(--color-critical)" }} />
        <div className="absolute -inset-y-1 w-0.5 bg-ink" style={{ left: `${(m.min_stock / max) * 100}%` }} />
      </div>
      <p className="mt-2 text-[13px] text-ink-3">{t("Minimum")}{" "}{formatQty(m.min_stock, m.unit)}{m.on_hand > m.usable && t(", {0} on hand cannot be used (expired or not released)", formatQty(m.on_hand - m.usable, m.unit))}</p>
    </div>
  );
}

export function MaterialSheet({ id, onClose }: { id: number | null; onClose: () => void }) {
  const query = useGet<MaterialDetail>(id ? `/inventory/materials/${id}` : null, undefined, { keep: false });
  const m = query.data;
  return (
    <Sheet open={id !== null} onOpenChange={(o) => !o && onClose()} title={m?.name ?? t("Raw material")} description={m && `${m.sku}, ${m.inci_name}`}>
      {query.isError ? <ErrorState error={query.error} /> : m ? <MaterialBody m={m} /> : <div className="space-y-4"><Skeleton className="h-24" /><Skeleton className="h-40" /></div>}
    </Sheet>
  );
}

function MaterialBody({ m }: { m: MaterialDetail }) {
  const [dialog, setDialog] = useState<"edit" | "receive" | null>(null);
  const [expected, setExpected] = useState<Lot | null>(null);
  const [lot, setLot] = useState<Lot | null>(null);
  const [usageOf, setUsageOf] = useState<number | null>(null);
  const options = useMaterialOptions();
  const movements = useGet<Page<Movement>>(`/inventory/materials/${m.id}/movements`, { size: 15 });
  const usage = useGet<LotUsage[]>(usageOf ? `/inventory/lots/${usageOf}/usage` : null, undefined, { keep: false });
  const edit = useSend((body: object) => api(`/inventory/materials/${m.id}`, { method: "PATCH", body }), t("Material saved"));
  const receive = useSend((body: object) => api(`/inventory/materials/${m.id}/receipts`, { method: "POST", body }), t("Delivery received"));
  const move = useSend((body: object) => api("/inventory/movements", { method: "POST", body }), t("Movement recorded"));
  const setStatus = useSend(({ id, status }: { id: number; status: string }) => api(`/inventory/lots/${id}`, { method: "PATCH", body: { status } }), t("Lot updated"));
  const f = m.forecast;
  const open = m.lots.filter((l) => l.status === "expected" || l.quantity_remaining > 0);
  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-56 flex-1"><Gauge m={m} /></div>
        <StatusBadge status={m.state} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => { setExpected(null); setDialog("receive"); }}><PackagePlus />{t("Receive stock")}</Button>
        <Button variant="outline" onClick={() => setDialog("edit")}><PenLine />{t("Edit")}</Button>
      </div>
      <section className="rounded-xl bg-sage-soft px-5 py-4">
        <h3 className="font-semibold">{t("Forecast")}</h3>
        <p className="mt-1">{f.available ? <>{t("At the current pace,")}{" "}<strong>{f.average_daily} {m.unit}{" "}{t("a day")}</strong>{t(", the usable stock lasts")}{" "}<strong>{formatNumber(f.days_of_cover)}{" "}{t("days")}</strong>{f.projected_stockout && <>{t(", until about")}{" "}{formatDate(f.projected_stockout)}</>}.</> : t("There is not enough consumption history for a forecast.")}</p>
        <p className="mt-1.5 text-[13px] text-ink-3">{t("Basis:")}{" "}{f.basis}</p>
      </section>
      <Facts className="sm:grid-cols-3" items={[[t("Category"), t(m.category)], [t("Supplier"), m.supplier_id ? <Link key="s" className="text-emerald hover:underline" href={`/suppliers?supplier=${m.supplier_id}`}>{m.supplier_name}</Link> : null], [t("Unit cost"), `${formatNumber(m.unit_cost, 2)} TND`], [t("Stock value"), formatMoney(m.stock_value)], [t("Next expiry"), formatDate(m.next_expiry)], [t("Storage"), m.storage_conditions || null]]} />
      {m.description && <p className="text-ink-2">{m.description}</p>}
      <section>
        <h3 className="mb-2 font-semibold">{t("Lots")}</h3>
        {!open.length ? <EmptyState title={t("No lot in stock")}>{t("Receive a delivery to add one.")}</EmptyState> : (
          <ul className="divide-y divide-line rounded-xl border border-line">
            {open.map((l) => {
              const left = l.expiry_date ? daysUntil(l.expiry_date) : null;
              const late = l.status === "expected" ? -daysUntil(l.expected_date) : 0;
              return (
                <li key={l.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <Code>{l.lot_number}</Code><StatusBadge status={l.status} />
                    {late > 0 && <Badge tone="bad">{late}{" "}{t("d late")}</Badge>}
                    {left !== null && left < 0 && <Badge tone="bad">{t("Expired")}</Badge>}
                    {left !== null && left >= 0 && left <= 30 && <Badge tone="warn">{t("Expires in")}{" "}{t("{0} d", left)}</Badge>}
                    <span className="ml-auto font-medium tabular-nums">{formatQty(l.status === "expected" ? l.quantity_ordered : l.quantity_remaining, m.unit)}</span>
                  </div>
                  <p className="mt-1 text-[13px] text-ink-3">{l.supplier?.name ?? t("No supplier")}, {l.status === "expected" ? t("expected {0}", formatDate(l.expected_date)) : t("received {0}, expires {1}", formatDate(l.received_date), formatDate(l.expiry_date))}{l.certificate_ref && t(", certificate {0}", l.certificate_ref)}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {l.status === "expected" ? <Button size="sm" variant="soft" onClick={() => { setExpected(l); setDialog("receive"); }}>{t("Receive")}</Button> : <>
                      <Button size="sm" variant="outline" onClick={() => setLot(l)}><Scale />{t("Record movement")}</Button>
                      <Button size="sm" variant="ghost" aria-expanded={usageOf === l.id} onClick={() => setUsageOf(usageOf === l.id ? null : l.id)}>{t("Where used")}</Button>
                      <Button asChild size="sm" variant="ghost"><Link href={`/recall?lot=${l.id}`}>{t("Simulate a recall")}</Link></Button>
                      {l.status === "released" && <Button size="sm" variant="ghost" onClick={() => setStatus.mutate({ id: l.id, status: "quarantine" })}>{t("Quarantine")}</Button>}
                      {l.status === "quarantine" && <Button size="sm" variant="ghost" onClick={() => setStatus.mutate({ id: l.id, status: "released" })}>{t("Release")}</Button>}
                    </>}
                  </div>
                  {usageOf === l.id && <p className="mt-2 text-[13px]">{!usage.data ? t("Loading…") : !usage.data.length ? t("Not used in any batch yet.") : usage.data.map((u) => <Link key={u.batch_id} href={`/production/${u.batch_id}`} className="mr-2 mb-1 inline-block rounded-md bg-sage px-2 py-0.5 font-medium text-emerald-deep hover:bg-sage-2">{u.batch_number}, {formatQty(u.quantity_consumed, m.unit)}</Link>)}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
      <section>
        <h3 className="mb-2 font-semibold">{t("Movements")}</h3>
        <div className="overflow-hidden rounded-xl border border-line [&_thead_tr]:border-t-0">
          <DataTable rows={movements.data?.items} rowKey={(r) => r.id} empty={<EmptyState title={t("No movement yet")} />} columns={[
            { key: "at", header: t("Date"), cell: (r) => <span className="whitespace-nowrap">{formatDateTime(r.occurred_at)}</span> },
            { key: "type", header: t("Movement"), cell: (r) => <>{label(r.movement_type)}<span className="block text-[13px] text-ink-3">{r.batch ? <Link className="text-emerald hover:underline" href={`/production/${r.batch.id}`}>{r.batch.batch_number}</Link> : r.note}</span></> },
            { key: "lot", header: t("Lot"), cell: (r) => <Code>{r.lot.lot_number}</Code> },
            { key: "qty", header: t("Quantity"), align: "right", cell: (r) => <span className={cn("font-medium", r.quantity > 0 && "text-good")}>{r.quantity > 0 && "+"}{formatQty(r.quantity, m.unit)}</span> },
          ]} />
        </div>
      </section>

      {options.ready && <FormDialog open={dialog === "edit"} onClose={() => setDialog(null)} title={t("Edit {0}", m.name)} submitLabel={t("Save changes")} schema={materialSchema} fields={materialFields(options.suppliers, options.categories)}
        defaults={{ name: m.name, inci_name: m.inci_name, category: m.category, supplier_id: m.supplier_id ?? "", min_stock: m.min_stock, unit_cost: m.unit_cost, storage_conditions: m.storage_conditions, description: m.description }} onSubmit={(v) => edit.mutateAsync(v)} />}
      <FormDialog open={dialog === "receive"} onClose={() => setDialog(null)} title={expected ? t("Receive {0}", expected.lot_number) : t("Receive {0}", m.name)} description={expected ? t("Ordered {0} from {1}", formatQty(expected.quantity_ordered, m.unit), expected.supplier?.name) : t("Adds a new lot to the stock")} submitLabel={t("Receive")}
        schema={receiptSchema} defaults={{ lot_number: expected?.lot_number ?? "", quantity: expected?.quantity_ordered ?? "", expiry_date: expected?.expiry_date ?? "", certificate_ref: expected?.certificate_ref ?? "", quarantine: false }}
        fields={[{ name: "lot_number", label: t("Lot number"), disabled: false }, { name: "quantity", label: t("Quantity ({0})", m.unit), type: "number" }, { name: "expiry_date", label: t("Expiry date"), type: "date" }, { name: "certificate_ref", label: t("Certificate of analysis") }, { name: "quarantine", label: t("Hold in quarantine until the laboratory releases it"), type: "checkbox" }]}
        onSubmit={(v) => receive.mutateAsync({ ...v, lot_id: expected?.id, supplier_id: expected ? undefined : m.supplier_id })} />
      <FormDialog open={lot !== null} onClose={() => setLot(null)} title={t("Movement on {0}", lot?.lot_number ?? "")} description={lot ? t("{0} left in this lot", formatQty(lot.quantity_remaining, m.unit)) : ""} submitLabel={t("Record")} schema={movementSchema}
        defaults={{ movement_type: "consumption", quantity: "", note: "" }}
        fields={[{ name: "movement_type", label: t("Type"), type: "select", options: [{ value: "consumption", label: t("Consumption") }, { value: "scrap", label: t("Scrap") }, { value: "adjustment", label: t("Count adjustment") }] }, { name: "quantity", label: t("Quantity ({0})", m.unit), type: "number", hint: t("An adjustment can be negative") }, { name: "note", label: t("Reason"), full: true }]}
        onSubmit={(v) => move.mutateAsync({ ...v, lot_id: lot!.id })} />
    </div>
  );
}
