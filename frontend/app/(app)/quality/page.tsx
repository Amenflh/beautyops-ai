"use client";

import { ShieldCheck } from "lucide-react";
import { NCPanel, QualityPanel } from "@/components/dashboard/panels";
import { InspectionSheet, NC_CATEGORIES, NCSheet, QualityActions, TESTS, inspectionColumns, ncColumns } from "@/components/quality/lists";
import { TabPanel, Tabs } from "@/components/ui/overlay";
import { Card, EmptyState, PageHeader, SearchInput, Select, Skeleton } from "@/components/ui/primitives";
import { QueryTable } from "@/components/ui/table";
import { useGet } from "@/hooks/use-api";
import { useSearchBox, useUrlState } from "@/hooks/use-url-state";
import { presetRange } from "@/lib/range";
import { cn, formatNumber, label } from "@/lib/utils";
import type { Batch, Dashboard, Inspection, NonConformity, Page, QualityKpis } from "@/types";
import { t } from "@/lib/i18n";

const RESULTS = ["pending", "requires_review", "passed", "failed"];

export default function QualityPage() {
  const url = useUrlState();
  const [search, setSearch] = useSearchBox(url);
  const tab = url.get("tab") || "inspections";
  const { data: k } = useGet<QualityKpis>("/quality/kpis");
  const { data: overview } = useGet<Dashboard>("/dashboard/overview", presetRange("6m"));
  const { data: batches } = useGet<Page<Batch>>("/production/batches", { size: 60, sort: "-planned_start" });
  const inspections = useGet<Page<Inspection>>(tab === "inspections" ? "/quality/inspections" : null, { q: url.get("q"), status: url.get("status"), test_category: url.get("test"), sort: url.get("sort"), page: url.page, size: 15 });
  const ncs = useGet<Page<NonConformity>>(tab === "nc" ? "/quality/non-conformities" : null, { status: url.get("nc_status"), category: url.get("category"), sort: url.get("sort"), page: url.page, size: 15 });
  const facts: [string, string, boolean, Record<string, string | null>][] = k ? [
    [t("Pass rate, 90 days"), k.pass_rate === null ? "–" : `${formatNumber(k.pass_rate, 1)} %`, false, { tab: null, status: null }],
    [t("Waiting for a result"), String(k.pending), false, { tab: null, status: "pending" }],
    [t("To review"), String(k.requires_review), k.requires_review > 0, { tab: null, status: "requires_review" }],
    [t("Open non-conformities"), String(k.open_non_conformities), k.critical_open > 0, { tab: "nc", nc_status: "unresolved" }],
    [t("Overdue actions"), String(k.overdue_actions), k.overdue_actions > 0, { tab: "nc", nc_status: "unresolved" }],
    [t("Average resolution"), k.average_resolution_days === null ? "–" : t("{0} days", formatNumber(k.average_resolution_days, 1)), false, { tab: "nc", nc_status: "resolved" }],
  ] : [];
  return (
    <>
      <PageHeader title={t("Quality control")} description={t("Inspections, non-conformities and corrective actions.")}><QualityActions batches={batches?.items.filter((b) => b.started_at) ?? []} /></PageHeader>
      <div className="mb-5 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line sm:grid-cols-3 xl:grid-cols-6">
        {!k ? <Skeleton className="col-span-full h-20 rounded-none" /> : facts.map(([name, value, alert, patch]) => <button key={name} type="button" onClick={() => url.set({ nc_status: null, category: null, page: null, ...patch })} className="bg-surface px-4 py-3 text-left hover:bg-sage-soft focus-visible:-outline-offset-2"><span className="block text-[13px] text-ink-2">{name}</span><span className={cn("text-[23px] font-semibold tabular-nums", alert && "text-bad")}>{value}</span></button>)}
      </div>
      {overview ? <div className="mb-6 grid gap-5 xl:grid-cols-12"><QualityPanel points={overview.quality_results} className="xl:col-span-7" /><NCPanel rows={overview.non_conformities} className="xl:col-span-5" /></div> : <Skeleton className="mb-6 h-80" />}
      <Tabs value={tab} onChange={(t) => url.set({ tab: t === "inspections" ? null : t, page: null, sort: null })} tabs={[{ value: "inspections", label: t("Inspections") }, { value: "nc", label: t("Non-conformities"), count: k?.open_non_conformities }]}>
        <TabPanel value="inspections"><Card>
          <div className="flex flex-wrap gap-3 px-5 py-4"><SearchInput value={search} onChange={setSearch} placeholder={t("Search reference, test or batch")} />
            <Select aria-label={t("Result")} className="w-auto" value={url.get("status")} onChange={(e) => url.set({ status: e.target.value, page: null })}><option value="">{t("All results")}</option>{RESULTS.map((r) => <option key={r} value={r}>{label(r)}</option>)}</Select>
            <Select aria-label={t("Test type")} className="w-auto" value={url.get("test")} onChange={(e) => url.set({ test: e.target.value, page: null })}><option value="">{t("All test types")}</option>{TESTS.map((t) => <option key={t} value={t}>{label(t)}</option>)}</Select></div>
          <QueryTable query={inspections} page={url.page} onPage={(p) => url.set({ page: p })} rowKey={(i) => i.id} onRow={(i) => url.set({ inspection: i.id })} sort={url.get("sort") || "-inspected_at"} onSort={(s) => url.set({ sort: s, page: null })} columns={inspectionColumns} empty={<EmptyState icon={ShieldCheck} title={t("No inspection matches")} />} />
        </Card></TabPanel>
        <TabPanel value="nc"><Card>
          <div className="flex flex-wrap gap-3 px-5 py-4">
            <Select aria-label={t("Status")} className="w-auto" value={url.get("nc_status")} onChange={(e) => url.set({ nc_status: e.target.value, page: null })}><option value="">{t("All statuses")}</option><option value="unresolved">{t("Not resolved")}</option><option value="open">{t("Open")}</option><option value="investigating">{t("Investigating")}</option><option value="resolved">{t("Resolved")}</option></Select>
            <Select aria-label={t("Category")} className="w-auto" value={url.get("category")} onChange={(e) => url.set({ category: e.target.value, page: null })}><option value="">{t("All categories")}</option>{NC_CATEGORIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}</Select></div>
          <QueryTable query={ncs} page={url.page} onPage={(p) => url.set({ page: p })} rowKey={(n) => n.id} onRow={(n) => url.set({ nc: n.id })} sort={url.get("sort")} onSort={(s) => url.set({ sort: s, page: null })} columns={ncColumns} empty={<EmptyState icon={ShieldCheck} title={t("No non-conformity matches")} />} />
        </Card></TabPanel>
      </Tabs>
      <InspectionSheet id={Number(url.get("inspection")) || null} onClose={() => url.set({ inspection: null })} />
      <NCSheet id={Number(url.get("nc")) || null} onClose={() => url.set({ nc: null })} />
    </>
  );
}
