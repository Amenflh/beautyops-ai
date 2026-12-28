"use client";

import { PackageSearch, Plus } from "lucide-react";
import { useState } from "react";
import { z } from "zod";
import { MaterialSheet, materialFields, materialSchema, useMaterialOptions } from "@/components/inventory/material-sheet";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { Card, EmptyState, PageHeader, SearchInput, Segmented, Select, StatusBadge } from "@/components/ui/primitives";
import { QueryTable } from "@/components/ui/table";
import { useGet, useSend } from "@/hooks/use-api";
import { useSearchBox, useUrlState } from "@/hooks/use-url-state";
import { cn, daysUntil, formatDate, formatMoney, formatNumber, formatQty } from "@/lib/utils";
import { api } from "@/services/api";
import type { InventoryAlerts, Material, Page } from "@/types";
import { t } from "@/lib/i18n";

const newSchema = materialSchema.extend({ sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9-]{2,31}$/, t("Capital letters, digits and dashes")), unit: z.enum(["kg", "g", "L"]) });

export default function InventoryPage() {
  const url = useUrlState();
  const [search, setSearch] = useSearchBox(url);
  const [creating, setCreating] = useState(false);
  const state = url.get("state"), sort = url.get("sort") || "name";
  const query = useGet<Page<Material>>("/inventory/materials", { q: url.get("q"), category: url.get("category"), state, sort, page: url.page, size: 20 });
  const { data: alerts } = useGet<InventoryAlerts>("/inventory/alerts");
  const options = useMaterialOptions();
  const create = useSend((body: object) => api<{ id: number }>("/inventory/materials", { method: "POST", body }), t("Material created"));
  const openMaterial = (id: number) => url.set({ material: id }, true);
  const overdue = alerts?.overdue_deliveries ?? [];
  return (
    <>
      <PageHeader title={t("Inventory")} description={t("Raw materials, lots and stock movements. Only released lots that have not expired count as usable.")}>
        <Button onClick={() => setCreating(true)} disabled={!options.ready}><Plus />{t("New material")}</Button>
      </PageHeader>
      {overdue.length > 0 && (
        <section className="mb-5 rounded-xl bg-warn-soft px-5 py-4">
          <h2 className="font-semibold text-warn">{overdue.length} {overdue.length === 1 ? t("delivery is") : t("deliveries are")}{" "}{t("overdue")}</h2>
          <ul className="mt-2 space-y-1">
            {overdue.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center gap-x-3">
                <button type="button" className="font-medium underline-offset-4 hover:underline" onClick={() => openMaterial(l.material.id)}>{formatQty(l.quantity_ordered, l.material.unit)}{" "}{t("of")}{" "}{l.material.name}</button>
                <span className="text-ink-2">{l.supplier?.name}{t(", promised")}{" "}{formatDate(l.expected_date)}, {-daysUntil(l.expected_date)}{" "}{t("d late")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Card>
        <div className="flex flex-wrap items-center gap-3 px-5 py-4">
          <SearchInput value={search} onChange={setSearch} placeholder={t("Search name, INCI or code")} />
          <Segmented label={t("Stock state")} value={state} onChange={(v) => url.set({ state: v, page: null })} options={[
            { value: "", label: t("All") }, { value: "low", label: t("Low {0}", alerts?.low_stock.length ?? "") }, { value: "expiring", label: t("Expiring {0}", alerts?.expiring.length ?? "") }, { value: "expired", label: t("Expired {0}", alerts?.expired.length ?? "") },
          ]} />
          <Select aria-label={t("Category")} className="w-auto sm:ml-auto" value={url.get("category")} onChange={(e) => url.set({ category: e.target.value, page: null })}>
            <option value="">{t("All categories")}</option>{options.categories.map((c) => <option key={c} value={c}>{t(c)}</option>)}
          </Select>
        </div>
        <QueryTable query={query} page={url.page} onPage={(p) => url.set({ page: p })} rowKey={(m) => m.id} onRow={(m) => openMaterial(m.id)} sort={sort} onSort={(s) => url.set({ sort: s, page: null })}
          empty={<EmptyState icon={PackageSearch} title={t("No material matches")}>{t("Change the search or the filters.")}</EmptyState>}
          columns={[
            { key: "name", header: t("Material"), sort: "name", cell: (m) => <><span className="font-medium">{m.name}</span><span className="block text-[13px] text-ink-3">{m.sku}, {m.inci_name}</span></> },
            { key: "category", header: t("Category"), sort: "category", cell: (m) => t(m.category) },
            { key: "usable", header: t("Usable"), sort: "usable", align: "right", cell: (m) => <span className={cn("font-medium", m.state !== "ok" && "text-warn")}>{formatQty(m.usable, m.unit)}</span> },
            { key: "min", header: t("Minimum"), sort: "min_stock", align: "right", cell: (m) => formatQty(m.min_stock, m.unit) },
            { key: "cover", header: t("Days of cover"), align: "right", cell: (m) => m.days_of_cover === null ? <span className="text-ink-3">–</span> : formatNumber(m.days_of_cover) },
            { key: "expiry", header: t("Next expiry"), sort: "next_expiry", cell: (m) => <span className={cn("whitespace-nowrap", m.next_expiry && daysUntil(m.next_expiry) <= 30 && "font-medium text-warn")}>{formatDate(m.next_expiry)}</span> },
            { key: "value", header: t("Value"), sort: "stock_value", align: "right", cell: (m) => <span className="whitespace-nowrap">{formatMoney(m.stock_value)}</span> },
            { key: "state", header: t("State"), cell: (m) => <StatusBadge status={m.state} /> },
          ]} />
      </Card>
      <MaterialSheet id={Number(url.get("material")) || null} onClose={() => url.set({ material: null })} />
      {options.ready && <FormDialog open={creating} onClose={() => setCreating(false)} title={t("New raw material")} submitLabel={t("Create material")} schema={newSchema}
        fields={[{ name: "sku", label: t("Code"), placeholder: "RM-016" }, { name: "unit", label: t("Unit"), type: "select", options: ["kg", "g", "L"].map((u) => ({ value: u, label: u })) }, ...materialFields(options.suppliers, options.categories)]}
        defaults={{ sku: "", unit: "kg", name: "", inci_name: "", category: options.categories[0] ?? "", supplier_id: "", min_stock: 0, unit_cost: 0, storage_conditions: "", description: "" }}
        onSubmit={async (v) => { const m = await create.mutateAsync(v); openMaterial(m.id); }} />}
    </>
  );
}
