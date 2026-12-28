"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { PenLine } from "lucide-react";
import { useState } from "react";
import { ActivityList } from "@/components/dashboard/panels";
import { Documents } from "@/components/production/documents";
import { CompositionBar, Formulations } from "@/components/products/formulations";
import { productFields, productSchema } from "@/components/products/product-form";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { TabPanel, Tabs } from "@/components/ui/overlay";
import { Card, CardHeader, Code, EmptyState, ErrorState, Facts, PageHeader, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/table";
import { useGet, useSend } from "@/hooks/use-api";
import { useUrlState } from "@/hooks/use-url-state";
import { STATUS_COLOR } from "@/lib/chart";
import { formatDate, formatNumber, formatQty, label } from "@/lib/utils";
import { api } from "@/services/api";
import type { Batch, Material, Page, ProductDetail } from "@/types";
import { ScrollPhoto } from "@/components/photos/product-photo";
import { t } from "@/lib/i18n";
import { productPhoto } from "@/lib/photos";

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const url = useUrlState();
  const [editing, setEditing] = useState(false);
  const query = useGet<ProductDetail>(`/products/${id}`);
  const batches = useGet<Page<Batch>>("/production/batches", { product_id: id, size: 50 });
  const materials = useGet<Page<Material>>("/inventory/materials", { size: 100 });
  const save = useSend((body: object) => api(`/products/${id}`, { method: "PUT", body }), t("Product saved"));
  if (query.isError) return <Card><ErrorState error={query.error} retry={() => query.refetch()} /></Card>;
  const p = query.data;
  if (!p) return <div className="space-y-5"><Skeleton className="h-16" /><Skeleton className="h-96" /></div>;
  const formula = p.formulations.find((f) => f.status === "approved") ?? [...p.formulations].sort((a, b) => b.version - a.version)[0];
  const stock = new Map(materials.data?.items.map((m) => [m.id, m]));
  return (
    <>
      <PageHeader title={p.name} description={<span className="flex flex-wrap items-center gap-2">{p.reference}, {label(p.category).toLowerCase()}{" "}{t("for")}{" "}{p.client_brand || t("own brand")} <StatusBadge status={p.status} /></span>}><Button variant="outline" onClick={() => setEditing(true)}><PenLine />{t("Edit")}</Button></PageHeader>
      <Tabs value={url.get("tab") || "overview"} onChange={(tab) => url.set({ tab: tab === "overview" ? null : tab })} tabs={[{ value: "overview", label: t("Overview") }, { value: "formulations", label: t("Formulations"), count: p.formulations.length }, { value: "ingredients", label: t("Ingredients") }, { value: "batches", label: t("Manufacturing history"), count: batches.data?.total }, { value: "documents", label: t("Quality documentation"), count: p.documents.length }, { value: "activity", label: t("Activity") }]}>
        <TabPanel value="overview">
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_25rem]">
            <div className="space-y-5">
              <Card className="p-5"><p className="mb-6 max-w-[70ch] text-[15px]">{p.description || t("No description yet.")}</p>{formula ? <><h2 className="mb-3 font-semibold">{t("Formula, version")}{" "}{formula.version}</h2><CompositionBar formulation={formula} /></> : <EmptyState title={t("No formula yet")} />}</Card>
              {!!batches.data?.items.length && (
                <Card>
                  <CardHeader title={t("Latest batches")}><button type="button" onClick={() => url.set({ tab: "batches" })} className="text-[13px] font-medium text-emerald underline-offset-4 hover:underline">{t("All history")}</button></CardHeader>
                  <ul className="pb-3">{[...batches.data.items].sort((x, y) => y.planned_start.localeCompare(x.planned_start)).slice(0, 5).map((b) => (
                    <li key={b.id}><Link href={`/production/${b.id}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1.5 px-5 py-2.5 hover:bg-sage-soft/60 sm:grid-cols-[8rem_minmax(0,1fr)_6rem_8.5rem]">
                      <Code>{b.batch_number}</Code>
                      <span className="order-3 col-span-2 h-2 overflow-hidden rounded-full bg-track sm:order-none sm:col-span-1"><span className="block h-full rounded-full" style={{ width: `${b.progress}%`, background: STATUS_COLOR[b.status] }} /></span>
                      <span className="hidden text-right tabular-nums sm:block">{formatNumber(b.actual_quantity ?? b.planned_quantity)}</span><span className="text-right"><StatusBadge status={b.status} /></span>
                    </Link></li>
                  ))}</ul>
                </Card>
              )}
            </div>
            <Card className="overflow-hidden"><ScrollPhoto {...productPhoto(p)} alt={p.name} priority sizes="(min-width: 1024px) 420px, 100vw" className="h-80" travel={8} /><Facts className="p-5" items={[[t("Development stage"), label(p.development_stage)], [t("Unit size"), `${p.unit_size_g} g`], [t("Launch"), formatDate(p.launch_date)], [t("Responsible"), p.responsible ? `${p.responsible.full_name}, ${p.responsible.job_title}` : null], [t("Linked to Odoo"), p.odoo_id ? t("Record {0}", p.odoo_id) : t("Not linked")]]} /></Card>
          </div>
        </TabPanel>
        <TabPanel value="formulations"><Formulations product={p} /></TabPanel>
        <TabPanel value="ingredients"><Card>
          <CardHeader title={t("Ingredients and stock")} description={formula ? t("Needs for 1,000 units with version {0}", formula.version) : undefined} />
          <DataTable rows={formula?.ingredients ?? []} rowKey={(i) => i.id} empty={<EmptyState title={t("No formula yet")} />} columns={[
            { key: "name", header: t("Ingredient"), cell: (i) => i.material.is_utility ? <span className="font-medium">{i.material.name}</span> : <Link href={`/inventory?material=${i.material.id}`} className="font-medium hover:text-emerald hover:underline">{i.material.name}</Link> },
            { key: "share", header: t("Share"), align: "right", cell: (i) => `${i.percentage} %` },
            { key: "need", header: t("For 1,000 units"), align: "right", cell: (i) => formatQty(p.unit_size_g * i.percentage / 100, i.material.unit) },
            { key: "stock", header: t("Usable stock"), align: "right", cell: (i) => { const m = stock.get(i.material.id); return m ? formatQty(m.usable, m.unit) : <span className="text-ink-3">{i.material.is_utility ? t("Produced on site") : "–"}</span>; } },
            { key: "state", header: t("State"), cell: (i) => { const m = stock.get(i.material.id); return m ? <StatusBadge status={m.state} /> : null; } },
          ]} /></Card></TabPanel>
        <TabPanel value="batches"><Card className="overflow-hidden [&_thead_tr]:border-t-0"><DataTable rows={batches.data?.items} rowKey={(b) => b.id} empty={<EmptyState title={t("Never manufactured")} />} columns={[
          { key: "n", header: t("Batch"), cell: (b) => <Link href={`/production/${b.id}`} className="hover:text-emerald hover:underline"><Code>{b.batch_number}</Code></Link> },
          { key: "s", header: t("Status"), cell: (b) => <StatusBadge status={b.status} /> }, { key: "d", header: t("Planned"), cell: (b) => t("{0} to {1}", formatDate(b.planned_start), formatDate(b.planned_end)) },
          { key: "q", header: t("Units"), align: "right", cell: (b) => formatNumber(b.actual_quantity ?? b.planned_quantity) }, { key: "l", header: t("Line"), cell: (b) => t(b.production_line) },
        ]} /></Card></TabPanel>
        <TabPanel value="documents"><Card className="p-5"><Documents docs={p.documents} parent={{ product_id: p.id }} /></Card></TabPanel>
        <TabPanel value="activity"><Card className="p-3"><ActivityList items={p.activity} /></Card></TabPanel>
      </Tabs>
      <FormDialog open={editing} onClose={() => setEditing(false)} title={t("Edit {0}", p.name)} submitLabel={t("Save changes")} schema={productSchema} fields={productFields} defaults={{ name: p.name, category: p.category, client_brand: p.client_brand, unit_size_g: p.unit_size_g, status: p.status, development_stage: p.development_stage, launch_date: p.launch_date ?? "", description: p.description }} onSubmit={(v) => save.mutateAsync(v)} />
    </>
  );
}
