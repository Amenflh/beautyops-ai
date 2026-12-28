"use client";

import Link from "next/link";
import { PenLine, Plus } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { FormDialog, numberField } from "@/components/ui/form-dialog";
import { Sheet } from "@/components/ui/overlay";
import { Badge, Card, Code, EmptyState, ErrorState, Facts, PageHeader, SearchInput, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { DataTable, QueryTable } from "@/components/ui/table";
import { useGet, useSend } from "@/hooks/use-api";
import { useSearchBox, useUrlState } from "@/hooks/use-url-state";
import { cn, daysUntil, formatDate, formatNumber, formatQty } from "@/lib/utils";
import { api } from "@/services/api";
import type { Page, Supplier, SupplierDetail } from "@/types";
import { t } from "@/lib/i18n";

const schema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{2,31}$/, t("Capital letters, digits and dashes")), name: z.string().trim().min(2, t("Enter a name")), specialty: z.string().trim(), city: z.string().trim(), country: z.string().trim(),
  contact_name: z.string().trim(), email: z.union([z.literal(""), z.email(t("Enter a valid email"))]), phone: z.string().trim(), lead_time_days: numberField(), is_active: z.boolean(),
});
const FIELDS = [
  { name: "name", label: t("Name") }, { name: "code", label: t("Code") }, { name: "specialty", label: t("Specialty") }, { name: "lead_time_days", label: t("Lead time (days)"), type: "number" as const }, { name: "city", label: t("City") }, { name: "country", label: t("Country") },
  { name: "contact_name", label: t("Contact") }, { name: "phone", label: t("Phone") }, { name: "email", label: t("Email"), type: "email" as const, full: true }, { name: "is_active", label: t("Active supplier"), type: "checkbox" as const },
];
const EMPTY = { code: "", name: "", specialty: "", city: "", country: "", contact_name: "", email: "", phone: "", lead_time_days: 14, is_active: true };

/** On-time rate as a bar, so suppliers compare at a glance. */
function OnTime({ value }: { value: number | null }) {
  if (value === null) return <span className="text-ink-3">{t("No delivery yet")}</span>;
  return <span className="flex items-center gap-2.5"><span className="h-2 w-24 rounded-full bg-track"><span className="block h-full rounded-full" style={{ width: `${value}%`, background: value >= 85 ? "var(--color-chart-1)" : value >= 65 ? "var(--color-low)" : "var(--color-critical)" }} /></span><span className="font-medium tabular-nums">{formatNumber(value)} %</span></span>;
}

export default function SuppliersPage() {
  const url = useUrlState();
  const [search, setSearch] = useSearchBox(url);
  const [creating, setCreating] = useState(false);
  const query = useGet<Page<Supplier>>("/suppliers", { q: url.get("q"), page: url.page, size: 20, sort: url.get("sort") });
  const create = useSend((body: object) => api("/suppliers", { method: "POST", body }), t("Supplier created"));
  return (
    <>
      <PageHeader title={t("Suppliers")} description={t("Delivery performance over the last 12 months, calculated from promised and actual reception dates.")}><Button onClick={() => setCreating(true)}><Plus />{t("New supplier")}</Button></PageHeader>
      <Card>
        <div className="px-5 py-4"><SearchInput value={search} onChange={setSearch} placeholder={t("Search suppliers")} /></div>
        <QueryTable query={query} page={url.page} onPage={(p) => url.set({ page: p })} rowKey={(s) => s.id} onRow={(s) => url.set({ supplier: s.id }, true)} sort={url.get("sort") || "name"} onSort={(s) => url.set({ sort: s })} empty={<EmptyState title={t("No supplier matches")} />} columns={[
          { key: "name", header: t("Supplier"), sort: "name", cell: (s) => <><span className="font-medium">{s.name}</span>{!s.is_active && <Badge className="ml-2">{t("Inactive")}</Badge>}<span className="block text-[13px] text-ink-3">{[s.city, t(s.country)].filter(Boolean).join(", ")}</span></> },
          { key: "specialty", header: t("Specialty"), cell: (s) => s.specialty || "–" },
          { key: "materials", header: t("Materials"), align: "right", cell: (s) => s.material_count },
          { key: "deliveries", header: t("Deliveries"), align: "right", cell: (s) => s.performance.deliveries },
          { key: "ontime", header: t("On time"), cell: (s) => <OnTime value={s.performance.on_time_rate} /> },
          { key: "delay", header: t("Average delay"), align: "right", cell: (s) => s.performance.average_delay_days ? t("{0} d", formatNumber(s.performance.average_delay_days, 1)) : "–" },
          { key: "overdue", header: t("Overdue now"), align: "right", cell: (s) => <span className={cn(s.performance.overdue > 0 && "font-semibold text-bad")}>{s.performance.overdue}</span> },
        ]} />
      </Card>
      <SupplierSheet id={Number(url.get("supplier")) || null} onClose={() => url.set({ supplier: null })} />
      <FormDialog open={creating} onClose={() => setCreating(false)} title={t("New supplier")} submitLabel={t("Create supplier")} schema={schema} fields={FIELDS} defaults={EMPTY} onSubmit={(v) => create.mutateAsync(v)} />
    </>
  );
}

function SupplierSheet({ id, onClose }: { id: number | null; onClose: () => void }) {
  const query = useGet<SupplierDetail>(id ? `/suppliers/${id}` : null, undefined, { keep: false });
  const [editing, setEditing] = useState(false);
  const save = useSend((body: object) => api(`/suppliers/${id}`, { method: "PUT", body }), t("Supplier saved"));
  const s = query.data;
  return (
    <Sheet open={id !== null} onOpenChange={(o) => !o && onClose()} title={s?.name ?? t("Supplier")} description={s && `${s.code}, ${s.specialty}`}>
      {query.isError ? <ErrorState error={query.error} /> : !s ? <Skeleton className="h-60" /> : (
        <div className="space-y-7">
          <div className="flex flex-wrap items-center justify-between gap-3"><OnTime value={s.performance.on_time_rate} /><Button variant="outline" onClick={() => setEditing(true)}><PenLine />{t("Edit")}</Button></div>
          <Facts className="sm:grid-cols-3" items={[[t("Deliveries"), s.performance.deliveries], [t("Late"), s.performance.late], [t("Overdue now"), s.performance.overdue], [t("Rejected lots"), s.performance.rejected], [t("Average delay"), s.performance.average_delay_days ? t("{0} days", formatNumber(s.performance.average_delay_days, 1)) : null], [t("Lead time"), t("{0} days", s.lead_time_days)], [t("Contact"), s.contact_name || null], [t("Email"), s.email || null], [t("Phone"), s.phone || null]]} />
          <section><h3 className="mb-2 font-semibold">{t("Materials supplied")}</h3><div className="flex flex-wrap gap-2">{s.materials.length ? s.materials.map((m) => <Link key={m.id} href={`/inventory?material=${m.id}`} className="rounded-md bg-sage px-2.5 py-1 text-[13px] font-medium text-emerald-deep hover:bg-sage-2">{m.name}</Link>) : <span className="text-ink-3">{t("None")}</span>}</div></section>
          <section><h3 className="mb-2 font-semibold">{t("Deliveries")}</h3><div className="overflow-hidden rounded-xl border border-line [&_thead_tr]:border-t-0"><DataTable rows={s.recent_deliveries} rowKey={(l) => l.id} empty={<EmptyState title={t("No delivery yet")} />} columns={[
            { key: "lot", header: t("Lot"), cell: (l) => <><Code>{l.lot_number}</Code><span className="block text-[13px] text-ink-3">{l.material.name}</span></> },
            { key: "qty", header: t("Ordered"), align: "right", cell: (l) => <span className="whitespace-nowrap">{formatQty(l.quantity_ordered, l.material.unit)}</span> },
            { key: "due", header: t("Promised"), cell: (l) => <span className="whitespace-nowrap">{formatDate(l.expected_date)}</span> },
            { key: "status", header: t("Received"), cell: (l) => l.received_date ? <span className={cn("whitespace-nowrap", l.received_date > l.expected_date && "text-warn")}>{formatDate(l.received_date)}</span> : daysUntil(l.expected_date) < 0 ? <Badge tone="bad">{-daysUntil(l.expected_date)}{" "}{t("d late")}</Badge> : <StatusBadge status="expected" /> },
          ]} /></div></section>
          <FormDialog open={editing} onClose={() => setEditing(false)} title={t("Edit {0}", s.name)} submitLabel={t("Save changes")} schema={schema} fields={FIELDS.filter((f) => f.name !== "code")} defaults={{ ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((k) => [k, s[k as keyof SupplierDetail]])) }} onSubmit={(v) => { const { code: _code, ...body } = v; void _code; return save.mutateAsync(body); }} />
        </div>
      )}
    </Sheet>
  );
}
