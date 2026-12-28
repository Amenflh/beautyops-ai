import { t } from "./i18n";
import { addDays, isoDate } from "./utils";

export type Preset = "30d" | "90d" | "6m" | "12m";
export const PRESETS: { value: Preset; label: string }[] = [
  { value: "30d", label: t("30 days") }, { value: "90d", label: t("90 days") }, { value: "6m", label: t("6 months") }, { value: "12m", label: t("12 months") },
];

export function presetRange(preset: Preset) {
  const now = new Date();
  const start = preset === "30d" ? addDays(-29) : preset === "90d" ? addDays(-89) : isoDate(new Date(now.getFullYear(), now.getMonth() - (preset === "6m" ? 5 : 11), 1));
  return { start, end: isoDate(now) };
}

/** Dates covered by one column of a chart: a month, or a week on short ranges. */
export function periodRange(period: string, monthly: boolean) {
  const first = new Date(`${period}T00:00:00`);
  const last = monthly ? new Date(first.getFullYear(), first.getMonth() + 1, 0) : new Date(first.getFullYear(), first.getMonth(), first.getDate() + 6);
  const today = isoDate(new Date());
  return { start: period, end: isoDate(last) > today ? today : isoDate(last) };
}

export const isMonthly = (start: string, end: string) => (new Date(end).getTime() - new Date(start).getTime()) / 86400000 > 92;
