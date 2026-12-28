"use client";

import { RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RangeFilter, readRange } from "@/components/charts/range-filter";
import { Ahead } from "@/components/dashboard/ahead";
import { Board, useBoard } from "@/components/dashboard/board";
import { ProductionFloor } from "@/components/dashboard/floor";
import { Insights } from "@/components/dashboard/insights";
import { Journey } from "@/components/dashboard/journey";
import { KpiStrip } from "@/components/dashboard/kpis";
import { LiveIndicator, ShiftSimulator } from "@/components/dashboard/live-controls";
import { ActivityList, ConsumptionPanel, DeadlinesPanel, NCPanel, QualityPanel, StatusPanel, StockPanel, VolumePanel } from "@/components/dashboard/panels";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { useGet, useMe } from "@/hooks/use-api";
import { useUrlState } from "@/hooks/use-url-state";
import { cn } from "@/lib/utils";
import type { Dashboard } from "@/types";
import { LOCALE, t } from "@/lib/i18n";

const PANELS = ["volume", "status", "stock", "consumption", "quality", "nc", "deadlines", "activity"];

export default function DashboardPage() {
  const url = useUrlState();
  const { start, end, category } = readRange(url);
  const [on, setOn] = useState(true);
  const live = on ? 8_000 : false;
  const board = useBoard(PANELS);
  const query = useGet<Dashboard>("/dashboard/overview", { start, end, category }, { live });
  const { data: me } = useMe();
  const [highlight, setHighlight] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const flash = (id: number | null) => {
    setHighlight(id);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setHighlight(null), 2500);
  };

  const d = query.data;
  const count = (n: number, one: string, many: string) => (n ? t(n === 1 ? one : many, n) : null);
  const headline = !d ? t("Dashboard") : [
    count(d.kpis.blocked_batches, "{0} batch blocked", "{0} batches blocked"), count(d.kpis.critical_stock, "{0} material below minimum", "{0} materials below minimum"),
  ].filter(Boolean).join(", ") || t("Production is running normally");
  const today = new Intl.DateTimeFormat(LOCALE, { weekday: "long", day: "numeric", month: "long" }).format(new Date());
  return (
    <>
      <PageHeader title={headline} description={me && t("Good to see you, {0}. This is the plant on {1}.", me.full_name.split(" ")[0], today)}>
        <LiveIndicator on={on} onToggle={() => setOn(!on)} updatedAt={query.dataUpdatedAt} fetching={query.isFetching} />
        <ShiftSimulator onEvent={flash} />
      </PageHeader>
      {query.isError && !d ? <Card><ErrorState error={query.error} retry={() => query.refetch()} /></Card> : (
        <div className="space-y-5">
          <Journey data={d} category={category} live={live} highlight={highlight} />
          <KpiStrip kpis={d?.kpis} history={d?.kpi_history} />
          <div className="grid gap-5 xl:grid-cols-12">
            <ProductionFloor category={category} live={live} highlight={highlight} className="xl:col-span-8" />
            <Insights risks={d?.risks} className="xl:col-span-4" />
          </div>
          <Ahead />
          <div className="flex flex-wrap items-center gap-3 pt-3">
            <h2 className="mr-auto text-lg font-semibold">{t("Trends")}</h2>
            {board.changed && <Button variant="ghost" onClick={board.reset}><RotateCcw />{t("Default layout")}</Button>}
            <RangeFilter url={url} />
          </div>
          {!d ? <div className="grid gap-5 xl:grid-cols-2">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-80" />)}</div> : (
            <Board board={board} className={cn("transition-opacity", query.isPlaceholderData && "opacity-60")} panels={[
              { key: "volume", title: t("Production volume"), span: 8, node: <VolumePanel data={d} url={url} className="h-full" /> },
              { key: "status", title: t("Batch status"), span: 4, node: <StatusPanel data={d} className="h-full" /> },
              { key: "stock", title: t("Raw material stock"), span: 6, node: <StockPanel data={d} className="h-full" /> },
              { key: "consumption", title: t("Material consumption"), span: 6, node: <ConsumptionPanel consumption={d.consumption} className="h-full" /> },
              { key: "quality", title: t("Quality control results"), span: 7, node: <QualityPanel points={d.quality_results} className="h-full" /> },
              { key: "nc", title: t("Non-conformities by category"), span: 5, node: <NCPanel rows={d.non_conformities} className="h-full" /> },
              { key: "deadlines", title: t("Production deadlines"), span: 6, node: <DeadlinesPanel rows={d.deadlines} className="h-full" /> },
              { key: "activity", title: t("Recent activity"), span: 6, node: <Card className="h-full"><CardHeader title={t("Recent activity")} description={t("Written by every action in the application")} /><div className="thin-scroll max-h-[420px] overflow-y-auto px-2 pb-3"><ActivityList items={d.activities} /></div></Card> },
            ]} />
          )}
        </div>
      )}
    </>
  );
}
