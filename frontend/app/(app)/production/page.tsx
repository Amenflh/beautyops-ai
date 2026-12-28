"use client";

import { useRouter } from "next/navigation";
import { Factory, Plus } from "lucide-react";
import { z } from "zod";
import { ProductThumb } from "@/components/photos/product-photo";
import { Button } from "@/components/ui/button";
import { FormDialog, numberField } from "@/components/ui/form-dialog";
import { Card, Code, EmptyState, PageHeader, SearchInput, Select, StatusBadge } from "@/components/ui/primitives";
import { QueryTable } from "@/components/ui/table";
import { useGet, useSend } from "@/hooks/use-api";
import { useSearchBox, useUrlState } from "@/hooks/use-url-state";
import { STATUS_COLOR } from "@/lib/chart";
import { addDays, cn, formatDate, formatNumber, label } from "@/lib/utils";
import { api } from "@/services/api";
import type { Batch, BatchStatus, Page, Product } from "@/types";
import { t } from "@/lib/i18n";

const STATUSES: BatchStatus[] = ["draft", "planned", "in_progress", "quality_check", "completed", "blocked"];
const schema = z.object({ product_id: numberField(1, t("Choose a product")), planned_quantity: numberField(1), planned_start: z.string().min(1, t("Choose a date")), planned_end: z.string().min(1, t("Choose a date")), production_line: z.string() })
  .refine((v) => v.planned_end >= v.planned_start, { path: ["planned_end"], message: t("The end must be after the start") });
const LINES = ["Line A - Emulsions", "Line B - Fluids", "Line C - Haircare"];

export default function ProductionPage() {
  const url = useUrlState();
  const router = useRouter();
  const [search, setSearch] = useSearchBox(url);
  const sort = url.get("sort") || "-planned_start", status = url.get("status");
  const query = useGet<Page<Batch>>("/production/batches", { q: url.get("q"), status, category: url.get("category"), late: url.get("late"), sort, page: url.page, size: 15 }, { live: 10_000 });
  const products = useGet<Page<Product>>("/products", { size: 100, status: "active" });
  const create = useSend((body: object) => api<Batch>("/production/batches", { method: "POST", body }), (b) => t("{0} created as a draft", b.batch_number));
  return (
    <>
      <PageHeader title={t("Production")} description={t("Every batch with its schedule, its progress and its status.")}><Button onClick={() => url.set({ new: 1 })}><Plus />{t("Plan a batch")}</Button></PageHeader>
      <Card>
        <div className="flex flex-wrap items-center gap-3 px-5 pt-4 pb-3">
          <SearchInput value={search} onChange={setSearch} placeholder={t("Search batch, order or product")} />
          <Select aria-label={t("Family")} className="w-auto" value={url.get("category")} onChange={(e) => url.set({ category: e.target.value, page: null })}><option value="">{t("All families")}</option>{["skincare", "haircare", "dermocosmetics"].map((c) => <option key={c} value={c}>{label(c)}</option>)}</Select>
          <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" className="size-4 accent-emerald" checked={url.get("late") === "true"} onChange={(e) => url.set({ late: e.target.checked ? "true" : null, page: null })} />{t("Late only")}</label>
        </div>
        <div role="group" aria-label={t("Status")} className="flex flex-wrap gap-1.5 px-5 pb-4">
          {["", ...STATUSES].map((s) => <button key={s} type="button" aria-pressed={status === s} onClick={() => url.set({ status: s, page: null })} className={cn("inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-[13px] text-ink-2 hover:border-emerald", status === s && "border-emerald bg-sage text-emerald-deep")}>{s && <span className="size-2 rounded-full" style={{ background: STATUS_COLOR[s as BatchStatus] }} />}{s ? label(s) : t("All")}</button>)}
        </div>
        <QueryTable query={query} page={url.page} onPage={(p) => url.set({ page: p })} rowKey={(b) => b.id} onRow={(b) => router.push(`/production/${b.id}`)} sort={sort} onSort={(s) => url.set({ sort: s, page: null })}
          empty={<EmptyState icon={Factory} title={t("No batch matches")}>{t("Change the filters, or plan a new batch.")}</EmptyState>}
          columns={[
            { key: "n", header: t("Batch"), sort: "batch_number", cell: (b) => <><Code>{b.batch_number}</Code><span className="block text-[13px] text-ink-3">{b.order_number}</span></> },
            { key: "p", header: t("Product"), cell: (b) => <span className="flex items-center gap-3"><ProductThumb product={b.product} /><span>{b.product.name}<span className="block text-[13px] text-ink-3">{b.product.client_brand}</span></span></span> },
            { key: "q", header: t("Units"), sort: "planned_quantity", align: "right", cell: (b) => <>{formatNumber(b.actual_quantity ?? b.planned_quantity)}{b.actual_quantity !== null && <span className="block text-[13px] text-ink-3">{t("of")}{" "}{formatNumber(b.planned_quantity)}</span>}</> },
            { key: "d", header: t("Due"), sort: "planned_end", cell: (b) => <span className="whitespace-nowrap">{formatDate(b.planned_end)}{b.days_late > 0 && <span className="block text-[13px] text-bad">{b.days_late}{" "}{t("d late")}</span>}</span> },
            { key: "l", header: t("Line"), cell: (b) => <>{t(b.production_line || "–")}<span className="block text-[13px] text-ink-3">{b.operator?.full_name}</span></> },
            { key: "g", header: t("Progress"), cell: (b) => <span className="flex items-center gap-2.5"><span className="h-2 w-24 rounded-full bg-track"><span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${b.progress}%`, background: STATUS_COLOR[b.status] }} /></span><span className="w-9 text-[13px] tabular-nums">{b.progress} %</span></span> },
            { key: "s", header: t("Status"), sort: "status", cell: (b) => <StatusBadge status={b.status} /> },
          ]} />
      </Card>
      {products.data && <FormDialog open={url.get("new") === "1"} onClose={() => url.set({ new: null })} title={t("Plan a batch")} description={t("Uses the approved formula of the product. The batch starts as a draft.")} submitLabel={t("Create batch")} schema={schema}
        defaults={{ product_id: "", planned_quantity: 1000, planned_start: addDays(3), planned_end: addDays(8), production_line: LINES[0] }}
        fields={[{ name: "product_id", label: t("Product"), type: "select", full: true, options: [{ value: "", label: t("Choose…") }, ...products.data.items.map((p) => ({ value: p.id, label: `${p.reference}, ${p.name}` }))] }, { name: "planned_quantity", label: t("Units"), type: "number" }, { name: "production_line", label: t("Line"), type: "select", options: LINES.map((l) => ({ value: l, label: t(l) })) }, { name: "planned_start", label: t("Start"), type: "date" }, { name: "planned_end", label: t("End"), type: "date" }]}
        onSubmit={async (v) => { const b = await create.mutateAsync(v); router.push(`/production/${b.id}`); }} />}
    </>
  );
}
