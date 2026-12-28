"use client";

import { RotateCcw } from "lucide-react";
import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Card, Segmented } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";

export interface Scenario { days: number; demand: number; delay: number }
export const BASE: Scenario = { days: 30, demand: 100, delay: 7 };

function Slider({ name, shown, ...input }: { name: string; shown: string } & Omit<React.ComponentProps<"input">, "name">) {
  const id = useId();
  const part = ((Number(input.value) - Number(input.min)) / (Number(input.max) - Number(input.min))) * 100;
  return (
    <div className="min-w-48 flex-1">
      <div className="flex justify-between gap-3 text-[13px]"><label htmlFor={id} className="text-ink-2">{name}</label><output htmlFor={id} className="font-semibold whitespace-nowrap tabular-nums">{shown}</output></div>
      <input id={id} type="range" className="slider mt-1.5 w-full" style={{ "--part": `${part}%` } as React.CSSProperties} aria-valuetext={shown} {...input} />
    </div>
  );
}

/** "What if": the server calculates every figure of the page again. Nothing is saved. */
export function ScenarioBar({ value, onChange }: { value: Scenario; onChange: (next: Scenario) => void }) {
  const changed = value.demand !== BASE.demand || value.delay !== BASE.delay || value.days !== BASE.days;
  return (
    <Card className="no-print top-16 z-20 lg:sticky flex flex-wrap items-end gap-x-8 gap-y-3 px-5 py-3.5 shadow-card">
      <Slider name={t("Demand")} shown={`${value.demand} %`} min={50} max={200} step={10} value={value.demand} onChange={(e) => onChange({ ...value, demand: Number(e.target.value) })} />
      <Slider name={t("Delivery delay")} shown={t("{0} days", value.delay)} min={0} max={45} step={1} value={value.delay} onChange={(e) => onChange({ ...value, delay: Number(e.target.value) })} />
      <div><p className="mb-1.5 text-[13px] text-ink-2">{t("Look ahead")}</p><Segmented label={t("Look ahead")} value={String(value.days)} onChange={(d) => onChange({ ...value, days: Number(d) })} options={[14, 30, 60, 90].map((d) => ({ value: String(d), label: t("{0} days", d) }))} /></div>
      <Button variant="ghost" disabled={!changed} onClick={() => onChange(BASE)}><RotateCcw />{t("Back to today")}</Button>
    </Card>
  );
}
