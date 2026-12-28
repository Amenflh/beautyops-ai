"use client";

import { Popover } from "radix-ui";
import { CalendarDays } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Segmented, Select } from "@/components/ui/primitives";
import type { useUrlState } from "@/hooks/use-url-state";
import { PRESETS, presetRange, type Preset } from "@/lib/range";
import { formatDate, isoDate } from "@/lib/utils";
import { t } from "@/lib/i18n";

/** Reads the period and the product family from the URL. */
export function readRange(url: ReturnType<typeof useUrlState>) {
  const start = url.get("start"), end = url.get("end");
  const custom = Boolean(start && end);
  const preset = (PRESETS.some((p) => p.value === url.get("range")) ? url.get("range") : "6m") as Preset;
  return { custom, preset, category: url.get("category"), ...(custom ? { start, end } : presetRange(preset)) };
}

export function RangeFilter({ url }: { url: ReturnType<typeof useUrlState> }) {
  const range = readRange(url);
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Segmented label={t("Period")} value={range.custom ? ("" as Preset) : range.preset} options={PRESETS} onChange={(v) => url.set({ range: v, start: null, end: null })} />
      <Popover.Root open={open} onOpenChange={setOpen}>
        <Popover.Trigger asChild>
          <Button variant={range.custom ? "soft" : "outline"}><CalendarDays />{range.custom ? `${formatDate(range.start)} – ${formatDate(range.end)}` : t("Custom")}</Button>
        </Popover.Trigger>
        <Popover.Portal>
          <Popover.Content align="start" sideOffset={6} className="z-50 w-72 rounded-xl border border-line bg-surface p-4 shadow-pop animate-in fade-in-0">
            <form className="space-y-3" onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              url.set({ start: String(data.get("start")), end: String(data.get("end")), range: null }, true);
              setOpen(false);
            }}>
              <DateFields start={range.start} end={range.end} />
              <Button type="submit" size="sm" className="w-full">{t("Apply")}</Button>
            </form>
          </Popover.Content>
        </Popover.Portal>
      </Popover.Root>
      <Select aria-label={t("Product family")} className="w-auto" value={range.category} onChange={(e) => url.set({ category: e.target.value })}>
        <option value="">{t("All product families")}</option><option value="skincare">{t("Skincare")}</option><option value="haircare">{t("Haircare")}</option><option value="dermocosmetics">{t("Dermocosmetics")}</option>
      </Select>
    </div>
  );
}

function DateFields({ start, end }: { start: string; end: string }) {
  const [from, setFrom] = useState(start);
  const today = isoDate(new Date());
  return (
    <>
      <label className="block text-[13px] font-medium">{t("From")}<Input type="date" name="start" required max={today} value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1" /></label>
      <label className="block text-[13px] font-medium">{t("To")}<Input type="date" name="end" required min={from} max={today} defaultValue={end} className="mt-1" /></label>
    </>
  );
}
