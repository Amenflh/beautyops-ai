"use client";

import { Bar, CartesianGrid, ComposedChart, ErrorBar, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartCard, ChartTip, Legend } from "@/components/charts/chart-card";
import { reducedMotion } from "@/components/charts/charts";
import { Card, CardHeader } from "@/components/ui/primitives";
import { AXIS, GRID, SERIES } from "@/lib/chart";
import { t } from "@/lib/i18n";
import { cn, formatNumber } from "@/lib/utils";
import type { Forecast, Method } from "@/types/planning";

export const METHOD: Record<Method, string> = { average: t("Average of the last 3 periods"), smoothing: t("Exponential smoothing"), trend: t("Linear trend") };

export function VolumeForecast({ volume, className }: { volume: Forecast["volume"]; className?: string }) {
  const rows = volume.points.map((p) => ({ ...p, spread: p.forecast === null ? null : [p.forecast - (p.low ?? 0), (p.high ?? 0) - p.forecast] }));
  return (
    <ChartCard className={className} title={t("Released units, by period of 4 weeks")} description={t("The thin line shows the usual error of the method")}
      table={{ head: [t("Period"), t("Released units"), t("Forecast"), t("Low"), t("High")], rows: volume.points.map((p) => [p.label, p.units, p.forecast, p.low, p.high]) }}>
      <Legend items={[{ key: "units", label: t("Released units"), color: SERIES[0] }, { key: "forecast", label: t("Forecast"), color: "color-mix(in srgb, var(--color-chart-1) 38%, var(--color-surface))" }]} />
      <ResponsiveContainer width="100%" height={300}>
        <ComposedChart data={rows} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid {...GRID} />
          <XAxis dataKey="label" {...AXIS} minTickGap={14} />
          <YAxis {...AXIS} width={44} tickFormatter={(v: number) => (v >= 1000 ? `${formatNumber(v / 1000, 1)}k` : formatNumber(v))} />
          <Tooltip cursor={{ fill: "var(--color-sage-soft)" }} content={(p) => (
            <ChartTip active={p.active} payload={p.payload as never} label={t("4 weeks from {0}", p.label)} unit={t("units")}
              extra={(row) => row.low !== null && <p className="text-ink-3">{t("between {0} and {1}", formatNumber(Number(row.low)), formatNumber(Number(row.high)))}</p>} />
          )} />
          <Bar dataKey="units" name={t("Released units")} stackId="a" fill={SERIES[0]} radius={4} maxBarSize={38} animationDuration={400} isAnimationActive={!reducedMotion()} />
          <Bar dataKey="forecast" name={t("Forecast")} stackId="a" fill={SERIES[0]} fillOpacity={0.38} radius={4} maxBarSize={38} animationDuration={400} isAnimationActive={!reducedMotion()}>
            <ErrorBar dataKey="spread" width={7} strokeWidth={1.5} stroke="var(--color-ink-2)" />
          </Bar>
        </ComposedChart>
      </ResponsiveContainer>
    </ChartCard>
  );
}

/** Three methods are tested on the past; the page uses the one with the smallest error. */
export function MethodCard({ volume, className }: { volume: Forecast["volume"]; className?: string }) {
  const rows = (Object.entries(volume.errors) as [Method, number][]).sort((a, b) => a[1] - b[1]);
  const max = Math.max(...rows.map((r) => r[1]), 1);
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader title={t("How far off is it?")} description={t("Average error when the last {0} periods are predicted from the earlier ones", volume.tested)} />
      <ul className="space-y-4 px-5 pt-1">
        {rows.map(([method, error]) => (
          <li key={method}>
            <p className="flex justify-between gap-3 text-[13px]"><span className={method === volume.method ? "font-semibold" : "text-ink-2"}>{METHOD[method]}</span><span className="whitespace-nowrap tabular-nums">{t("{0} units", formatNumber(error))}</span></p>
            <span className="mt-1.5 block h-2 rounded-full bg-track"><span className={cn("block h-full rounded-full transition-[width] duration-500", method === volume.method ? "bg-chart-1" : "bg-idle")} style={{ width: `${(error / max) * 100}%` }} /></span>
          </li>
        ))}
      </ul>
      <p className="mt-auto px-5 pt-5 pb-5 text-[13px] text-ink-2">{t("{0} wins, so the page uses it. The calculation is statistical: no language model takes part.", METHOD[volume.method])}</p>
    </Card>
  );
}
