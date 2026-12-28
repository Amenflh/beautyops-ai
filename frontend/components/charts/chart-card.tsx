"use client";

import { ChartColumn, Table2 } from "lucide-react";
import { useState } from "react";
import { Card, CardHeader, Hint } from "@/components/ui/primitives";
import { cn, formatNumber } from "@/lib/utils";
import { t } from "@/lib/i18n";

export interface TableData { head: string[]; rows: (string | number | null)[][] }

/** Chart frame. Every chart can be read as a table, so colour is never the only information. */
export function ChartCard({ title, description, controls, table, children, className }: {
  title: string; description?: React.ReactNode; controls?: React.ReactNode; table: TableData; children: React.ReactNode; className?: string;
}) {
  const [asTable, setAsTable] = useState(false);
  const Icon = asTable ? ChartColumn : Table2;
  return (
    <Card className={cn("print-block flex flex-col", className)}>
      <CardHeader title={title} description={description}>
        {controls}
        <Hint text={asTable ? t("Show the chart") : t("Show the figures")}>
          <button type="button" aria-label={asTable ? t("Show {0} as a chart", title) : t("Show {0} as a table", title)} onClick={() => setAsTable(!asTable)} className="no-print grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-track hover:text-ink"><Icon className="size-4" /></button>
        </Hint>
      </CardHeader>
      <div className="flex-1 px-5 pb-4">
        {asTable ? (
          <div className="thin-scroll max-h-72 overflow-auto">
            <table className="w-full text-[13px]">
              <thead className="sticky top-0 bg-surface"><tr>{table.head.map((h, i) => <th key={h} scope="col" className={cn("border-b border-line py-1.5 pr-3 font-medium whitespace-nowrap text-ink-3", i ? "text-right" : "text-left")}>{h}</th>)}</tr></thead>
              <tbody>{table.rows.map((row, r) => <tr key={r} className="border-b border-line-2 last:border-0">{row.map((c, i) => <td key={i} className={cn("py-1.5 pr-3", i && "text-right tabular-nums")}>{typeof c === "number" ? formatNumber(c, 1) : (c ?? "–")}</td>)}</tr>)}</tbody>
            </table>
          </div>
        ) : children}
      </div>
    </Card>
  );
}

export function Legend({ items, active, onToggle }: { items: { key: string; label: string; color: string }[]; active?: string | null; onToggle?: (key: string) => void }) {
  return (
    <ul className="mb-2 flex flex-wrap gap-x-1 gap-y-1 text-[13px]">
      {items.map((i) => {
        const swatch = <><span className="size-2.5 rounded-[3px]" style={{ background: i.color }} />{i.label}</>;
        const style = cn("inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-ink-2", active && active !== i.key && "opacity-45");
        return <li key={i.key}>{onToggle ? <button type="button" aria-pressed={active === i.key} onClick={() => onToggle(i.key)} className={cn(style, "hover:bg-track", active === i.key && "bg-sage text-emerald-deep")}>{swatch}</button> : <span className={style}>{swatch}</span>}</li>;
      })}
    </ul>
  );
}

interface TipItem { dataKey?: unknown; name?: unknown; value?: unknown; color?: string; payload?: Record<string, unknown> }
export interface TipProps { active?: boolean; payload?: readonly TipItem[]; label?: unknown; unit?: string; total?: boolean; note?: string; extra?: (row: Record<string, unknown>) => React.ReactNode }

export function ChartTip({ active, payload, label, unit = "", total, note, extra }: TipProps) {
  if (!active || !payload?.length) return null;
  const rows = payload.filter((p) => p.value !== null && p.value !== undefined && (payload.length < 3 || Number(p.value) !== 0));
  const text = (v: unknown) => `${formatNumber(Number(v), 1)}${unit === "%" ? " %" : unit ? ` ${unit}` : ""}`;
  return (
    <div className="min-w-40 rounded-lg border border-line bg-surface px-3 py-2 text-[13px] shadow-pop">
      <p className="mb-1 font-semibold">{String(label ?? "")}</p>
      {rows.length ? rows.map((p) => (
        <p key={String(p.dataKey)} className="flex items-center gap-2"><span className="size-2 rounded-[2px]" style={{ background: p.color }} /><span className="text-ink-2">{String(p.name)}</span><span className="ml-auto pl-4 font-medium tabular-nums">{text(p.value)}</span></p>
      )) : <p className="text-ink-3">{t("No data")}</p>}
      {total && rows.length > 1 && <p className="mt-1 flex justify-between border-t border-line pt-1 font-semibold">{t("Total")}<span className="tabular-nums">{text(rows.reduce((s, p) => s + Number(p.value), 0))}</span></p>}
      {extra?.(payload[0].payload ?? {})}
      {note && <p className="mt-1 text-xs text-ink-3">{note}</p>}
    </div>
  );
}
