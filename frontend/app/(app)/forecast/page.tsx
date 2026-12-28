"use client";

import { useState } from "react";
import { KpiCell, KpiGrid } from "@/components/dashboard/kpis";
import { BatchForecasts } from "@/components/forecast/batches";
import { Runway } from "@/components/forecast/runway";
import { BASE, ScenarioBar, type Scenario } from "@/components/forecast/scenario";
import { MethodCard, VolumeForecast } from "@/components/forecast/volume";
import { Card, ErrorState, PageHeader, Skeleton } from "@/components/ui/primitives";
import { useGet } from "@/hooks/use-api";
import { t } from "@/lib/i18n";
import { cn, formatDay, formatNumber } from "@/lib/utils";
import type { Forecast } from "@/types/planning";

function Figures({ f }: { f: Forecast }) {
  const k = f.kpis, points = f.volume.points;
  const past = points.filter((p) => p.units !== null), next = points[past.length];
  return (
    <KpiGrid>
      <KpiCell days={points.slice(0, past.length + 1).map((p) => p.start)} kpi={{ name: t("Units, next 28 days"), value: k.next_units, history: [...past.map((p) => p.units ?? 0), k.next_units], note: t("between {0} and {1}", formatNumber(next.low), formatNumber(next.high)), href: "#volume" }} />
      <KpiCell kpi={{ name: t("Open batches against the usual pace"), value: k.load_rate ?? 0, unit: "%", note: t("{0} units to finish", formatNumber(k.planned_units)), tone: (k.load_rate ?? 0) > 120 ? "warn" : "good", href: "/production" }} />
      <KpiCell kpi={{ name: t("Batches expected late"), value: k.late_batches, unit: t("of {0}", k.open_batches), note: k.on_time_rate === null ? t("No open batch") : t("{0} % on time", k.on_time_rate), tone: k.late_batches ? "bad" : "good", href: "#batches" }} />
      <KpiCell kpi={{ name: t("Materials running out"), value: k.stockouts, unit: t("of {0}", k.materials), note: k.first_stockout ? t("the first on {0}", formatDay(k.first_stockout)) : t("none in this period"), tone: k.stockouts ? "bad" : "good", href: "#materials" }} />
      <KpiCell kpi={{ name: t("Purchases to plan"), value: k.order_budget, unit: "TND", note: t("{0} materials to order", k.orders), href: "/automation?agent=purchasing" }} />
      <KpiCell kpi={{ name: t("Usual error"), value: k.error_rate ?? 0, digits: 1, unit: "%", note: t("measured on {0} past periods", f.volume.tested), href: "#volume" }} />
    </KpiGrid>
  );
}

export default function ForecastPage() {
  const [scenario, setScenario] = useState<Scenario>(BASE);
  const query = useGet<Forecast>("/forecast", { ...scenario });
  const f = query.data;
  return (
    <>
      <PageHeader title={!f ? t("Forecasts") : f.kpis.stockouts ? t(f.kpis.stockouts === 1 ? "{0} material runs out within {1} days" : "{0} materials run out within {1} days", f.kpis.stockouts, f.days) : t("Every material is covered for {0} days", f.days)}
        description={t("Estimates calculated from the records of the demo factory. Move the sliders to test a situation: nothing is saved.")} />
      {query.isError && !f ? <Card><ErrorState error={query.error} retry={() => query.refetch()} /></Card> : (
        <div className="space-y-5">
          <ScenarioBar value={scenario} onChange={setScenario} />
          {!f ? <><Skeleton className="h-36" /><Skeleton className="h-96" /></> : (
            <div className={cn("space-y-5 transition-opacity duration-300 [&_[id]]:scroll-mt-44", query.isPlaceholderData && "opacity-80")}>
              <Figures f={f} />
              <div id="materials"><Runway materials={f.materials} days={f.days} /></div>
              <div id="volume" className="grid gap-5 xl:grid-cols-12"><VolumeForecast volume={f.volume} className="xl:col-span-8" /><MethodCard volume={f.volume} className="xl:col-span-4" /></div>
              <div id="batches"><BatchForecasts rows={f.batches} /></div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
