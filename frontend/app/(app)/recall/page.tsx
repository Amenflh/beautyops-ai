"use client";

import Link from "next/link";
import { Printer, Radar } from "lucide-react";
import { useState } from "react";
import { flushSync } from "react-dom";
import { KpiCell, KpiGrid } from "@/components/dashboard/kpis";
import { Actions, Spread } from "@/components/recall/spread";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, ErrorState, PageHeader, SearchInput, Skeleton, StatusBadge } from "@/components/ui/primitives";
import { DataTable } from "@/components/ui/table";
import { useGet } from "@/hooks/use-api";
import { useSearchBox, useUrlState } from "@/hooks/use-url-state";
import { t } from "@/lib/i18n";
import { cn, formatDate, formatNumber, formatQty } from "@/lib/utils";
import type { Recall, RecallChoice } from "@/types/planning";

export default function RecallPage() {
  const url = useUrlState();
  const [search, setSearch] = useSearchBox(url);
  const [client, setClient] = useState<{ lot: number; name: string } | null>(null);
  const lots = useGet<RecallChoice[]>("/recall/lots", { q: url.get("q") });
  const all = useGet<RecallChoice[]>("/recall/lots");
  // Without a choice, the page opens on a lot that is partly gone and partly on site.
  const first = all.data?.find((l) => l.released > 0 && l.released < l.batches) ?? all.data?.[0];
  const id = Number(url.get("lot")) || first?.id;
  const query = useGet<Recall>(id ? `/recall/lots/${id}` : null);
  const r = query.data, k = r?.kpis;
  const chosen = client && client.lot === r?.lot.id ? client.name : null;
  const rows = r?.batches.filter((b) => !chosen || b.client === chosen);
  // The printed file is always complete, whatever client is selected on screen.
  const print = () => { flushSync(() => setClient(null)); window.print(); };
  return (
    <>
      <PageHeader title={t("Lot recall")} description={t("If a raw material lot is faulty, which batches contain it and who received them? This is a simulation: nothing is changed.")}>
        <Button variant="outline" disabled={!r} onClick={print}><Printer />{t("Print the recall file")}</Button>
      </PageHeader>
      <div className="grid items-start gap-5 xl:grid-cols-[17rem_minmax(0,1fr)] print:block">
        <Card className="no-print xl:sticky xl:top-20">
          <div className="p-4"><SearchInput value={search} onChange={setSearch} placeholder={t("Search a lot or material")} className="sm:w-full" /></div>
          {lots.isError ? <ErrorState error={lots.error} retry={() => lots.refetch()} /> : !lots.data ? <div className="space-y-2 px-4 pb-4"><Skeleton className="h-12" /><Skeleton className="h-12" /><Skeleton className="h-12" /></div> : !lots.data.length ? <EmptyState title={t("No lot matches")}>{t("Only lots already used in production appear here.")}</EmptyState> : (
            <ul className="thin-scroll max-h-64 overflow-y-auto border-t border-line xl:max-h-[34rem]">
              {lots.data.map((l) => (
                <li key={l.id} className="border-b border-line last:border-b-0">
                  <button type="button" aria-pressed={l.id === id} onClick={() => url.set({ lot: l.id })} className={cn("flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-sage-soft focus-visible:-outline-offset-2", l.id === id && "bg-sage-soft")}>
                    <span className="min-w-0"><span className={cn("block truncate font-medium", l.id === id && "text-emerald")}>{l.material}</span><span className="block text-[13px] text-ink-3 tabular-nums">{l.lot_number}</span></span>
                    <span className="shrink-0 text-[13px] text-ink-2 tabular-nums">{t(l.batches === 1 ? "{0} batch" : "{0} batches", l.batches)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {query.isError ? <Card><ErrorState error={query.error} retry={() => query.refetch()} /></Card> : all.data && !id ? <Card><EmptyState icon={Radar} title={t("No lot matches")}>{t("Only lots already used in production appear here.")}</EmptyState></Card> : !r || !k ? <div className="space-y-5"><Skeleton className="h-28" /><Skeleton className="h-80" /></div> : (
          <div className="min-w-0 space-y-5">
            <KpiGrid className="sm:grid-cols-4 xl:grid-cols-4">
              <KpiCell kpi={{ name: t("Units already released"), value: k.released_units, note: k.released_batches ? t(k.released_batches === 1 ? "in {0} batch" : "in {0} batches", k.released_batches) : t("nothing has left the site"), tone: k.released_units ? "bad" : "good", href: "#batches" }} />
              <KpiCell kpi={{ name: t("Clients to inform"), value: k.clients, note: t(k.products === 1 ? "{0} product concerned" : "{0} products concerned", k.products), tone: k.clients ? "bad" : "good", href: "#spread" }} />
              <KpiCell kpi={{ name: t("Batches still on site"), value: k.held_batches, note: t("{0} units can be stopped", formatNumber(k.held_units)), tone: k.held_batches ? "warn" : "good", href: "#batches" }} />
              <KpiCell kpi={{ name: t("Left in stock"), value: r.lot.remaining, digits: r.lot.remaining % 1 ? 1 : 0, unit: r.lot.unit, note: t("received {0}, expires {1}", formatDate(r.lot.received_date), formatDate(r.lot.expiry_date)), href: `/inventory?material=${r.lot.material_id}` }} />
            </KpiGrid>
            <Card id="spread" className="print-block scroll-mt-24">
              <CardHeader title={t("Where this lot went")} description={r.lot.supplier ? t("Red links have left the site. Select a client to see only its batches.") : undefined} />
              <Spread recall={r} client={chosen} onClient={(name) => setClient(name ? { lot: r.lot.id, name } : null)} />
            </Card>
            <div className="grid items-start gap-5 2xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] print:block print:space-y-5">
              <Card id="batches" className="print-block scroll-mt-24 overflow-hidden">
                <CardHeader title={chosen ? t("Batches for {0}", chosen) : t("Batches concerned")}>{chosen && <Button size="sm" variant="ghost" className="no-print" onClick={() => setClient(null)}>{t("Show all")}</Button>}</CardHeader>
                <DataTable rows={rows} rowKey={(b) => b.id} columns={[
                  { key: "b", header: t("Batch"), cell: (b) => <><Link href={`/production/${b.id}`} className="font-medium whitespace-nowrap hover:text-emerald hover:underline">{b.batch_number}</Link><span className="block text-[13px] text-ink-3">{b.product.name}</span></> },
                  { key: "c", header: t("Client"), cell: (b) => b.client },
                  { key: "s", header: t("Status"), cell: (b) => <StatusBadge status={b.status} /> },
                  { key: "d", header: t("Released on"), cell: (b) => <span className="whitespace-nowrap">{formatDate(b.completed_at)}</span> },
                  { key: "q", header: t("Lot used"), align: "right", cell: (b) => formatQty(b.consumed, r.lot.unit) },
                  { key: "u", header: t("Units"), align: "right", cell: (b) => <span className="font-medium">{formatNumber(b.units)}</span> },
                ]} />
              </Card>
              <Card className="print-block"><CardHeader title={t("What to do")} /><Actions recall={r} /></Card>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
