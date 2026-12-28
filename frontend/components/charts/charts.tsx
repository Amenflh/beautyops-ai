"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS, GRID } from "@/lib/chart";
import { t } from "@/lib/i18n";
import { formatNumber } from "@/lib/utils";
import { ChartTip } from "./chart-card";

export interface Series { key: string; label: string; color: string }
type Row = object;

const compact = (v: number) => (Math.abs(v) >= 1000 ? `${formatNumber(v / 1000, 1)}k` : formatNumber(v, 1));
export const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Stacked columns over time. A click on a period calls onSelect. */
export function StackedColumns({ data, series, unit, height = 260, onSelect, target, note, extra }: {
  data: Row[]; series: Series[]; unit?: string; height?: number; onSelect?: (index: number) => void; target?: { key: string; label: string }; note?: string;
  extra?: (row: Record<string, unknown>) => React.ReactNode;
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <ComposedChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} className={onSelect ? "[&_.recharts-surface]:cursor-pointer" : undefined}
        onClick={onSelect ? (s) => { if (s?.activeTooltipIndex != null) onSelect(Number(s.activeTooltipIndex)); } : undefined}>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="label" {...AXIS} minTickGap={14} />
        <YAxis {...AXIS} width={40} tickFormatter={compact} />
        <Tooltip cursor={{ fill: "var(--color-sage-soft)" }} content={(p) => <ChartTip active={p.active} payload={p.payload as never} label={p.label} unit={unit} total={!target} note={note} extra={extra} />} />
        {series.map((s) => <Bar key={s.key} dataKey={s.key} name={s.label} stackId="a" fill={s.color} stroke="var(--color-surface)" strokeWidth={1.5} radius={3} maxBarSize={44} animationDuration={500} isAnimationActive={!reducedMotion()} />)}
        {target && <Line dataKey={target.key} name={target.label} stroke="var(--color-ink-2)" strokeWidth={2} strokeDasharray="4 4" dot={false} type="linear" isAnimationActive={false} />}
      </ComposedChart>
    </ResponsiveContainer>
  );
}

export function TrendArea({ data, dataKey, name, color, unit, height = 260 }: { data: Row[]; dataKey: string; name: string; color: string; unit?: string; height?: number }) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="label" {...AXIS} minTickGap={14} />
        <YAxis {...AXIS} width={40} tickFormatter={compact} />
        <Tooltip cursor={{ stroke: "var(--color-edge)" }} content={(p) => <ChartTip active={p.active} payload={p.payload as never} label={p.label} unit={unit} />} />
        <Area dataKey={dataKey} name={name} type="monotone" stroke={color} strokeWidth={2} fill={color} fillOpacity={0.12} activeDot={{ r: 5, stroke: "var(--color-surface)", strokeWidth: 2 }} animationDuration={500} isAnimationActive={!reducedMotion()} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function TrendLine({ data, dataKey, name, color, unit, target, height = 180, domain }: {
  data: Row[]; dataKey: string; name: string; color: string; unit?: string; target?: number; height?: number; domain?: [number | "auto", number | "auto"];
}) {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
        <CartesianGrid {...GRID} />
        <XAxis dataKey="label" {...AXIS} minTickGap={14} />
        <YAxis {...AXIS} width={40} domain={domain ?? [0, "auto"]} tickFormatter={compact} />
        <Tooltip cursor={{ stroke: "var(--color-edge)" }} content={(p) => <ChartTip active={p.active} payload={p.payload as never} label={p.label} unit={unit} />} />
        {target !== undefined && <ReferenceLine y={target} stroke="var(--color-axis)" strokeDasharray="4 4" label={{ value: t("Target {0}", `${target}${unit === "%" ? " %" : ""}`), position: "insideBottomRight", fill: "var(--color-axis)", fontSize: 12 }} />}
        <Line dataKey={dataKey} name={name} type="linear" connectNulls stroke={color} strokeWidth={2} dot={{ r: 3.5, fill: color, stroke: "var(--color-surface)", strokeWidth: 1.5 }} activeDot={{ r: 5.5, stroke: "var(--color-surface)", strokeWidth: 2 }} animationDuration={500} isAnimationActive={!reducedMotion()} />
      </LineChart>
    </ResponsiveContainer>
  );
}

/** Horizontal ranking with the value at the end of each bar. */
export function RankBars({ data, unit, color = "var(--color-chart-1)", target, onSelect }: { data: { label: string; value: number }[]; unit?: string; color?: string; target?: number; onSelect?: (index: number) => void }) {
  const wide = Math.min(170, Math.max(...data.map((d) => d.label.length)) * 7 + 12);
  return (
    <ResponsiveContainer width="100%" height={data.length * 34 + 12}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 70, left: 0, bottom: 4 }}>
        <XAxis type="number" hide domain={[0, target ? (max: number) => Math.max(max, target * 1.1) : "auto"]} />
        <YAxis type="category" dataKey="label" {...AXIS} width={wide} interval={0} />
        <Tooltip cursor={{ fill: "var(--color-sage-soft)" }} content={(p) => <ChartTip active={p.active} payload={p.payload as never} label={p.label} unit={unit} />} />
        {target !== undefined && <ReferenceLine x={target} stroke="var(--color-ink-2)" strokeDasharray="4 4" />}
        <Bar dataKey="value" name="Value" radius={[0, 4, 4, 0]} maxBarSize={16} isAnimationActive={!reducedMotion()} animationDuration={500} onClick={onSelect ? (_, i) => onSelect(i) : undefined} className={onSelect ? "cursor-pointer" : undefined}
          label={{ position: "right", fill: "var(--color-ink-2)", fontSize: 12, formatter: (v: unknown) => `${formatNumber(Number(v), 1)}${unit ? ` ${unit}` : ""}` }}>
          {data.map((d) => <Cell key={d.label} fill={target !== undefined && d.value < target ? "var(--color-critical)" : color} />)}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
