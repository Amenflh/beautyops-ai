import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Tone } from "@/types";
import { LOCALE, lang, t } from "./i18n";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

const day = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month: "short", year: "numeric" });
const dayTime = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });

/** A plain date (no time) is read as local, so it never shifts by one day. */
const toDate = (value: string) => new Date(value.length === 10 ? `${value}T00:00:00` : value);
export const formatDate = (value?: string | null) => (value ? day.format(toDate(value)) : "–");
const short = new Intl.DateTimeFormat(LOCALE, { day: "2-digit", month: "short" });
export const formatDay = (value: string) => short.format(toDate(value));
export const formatDateTime = (value?: string | null) => (value ? dayTime.format(toDate(value)) : "–");
export const formatNumber = (value?: number | null, digits = 0) =>
  value == null ? "–" : value.toLocaleString(LOCALE, { maximumFractionDigits: digits });
export const formatQty = (value: number | null | undefined, unit = "") => (value == null ? "–" : `${formatNumber(value, 3)} ${unit}`.trim());
export const formatMoney = (value: number) => `${formatNumber(Math.round(value))} TND`;
const BYTE = lang === "fr" ? "o" : "B";
export const formatSize = (bytes: number) => (bytes < 1024 ? `${bytes} ${BYTE}` : bytes < 1048576 ? `${Math.round(bytes / 1024)} K${BYTE}` : `${(bytes / 1048576).toFixed(1)} M${BYTE}`);

export const isoDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (days: number, from = new Date()) => isoDate(new Date(from.getFullYear(), from.getMonth(), from.getDate() + days));
export const daysUntil = (value: string) => Math.round((toDate(value).getTime() - toDate(isoDate(new Date())).getTime()) / 86400000);

export function timeAgo(value: string) {
  const seconds = Math.max(0, (Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return t("just now");
  if (seconds < 3600) return t("{0} min ago", Math.floor(seconds / 60));
  if (seconds < 86400) return t("{0} h ago", Math.floor(seconds / 3600));
  const days = Math.floor(seconds / 86400);
  return days < 30 ? t("{0} d ago", days) : formatDate(value);
}

export const initials = (name: string) => name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();

const LABELS: Record<string, string> = {
  in_progress: t("In progress"), quality_check: t("Quality check"), requires_review: t("Requires review"), in_review: t("In review"), scale_up: t("Scale-up"),
  material_shortage: t("Material shortage"), quality_deviation: t("Quality deviation"), not_recorded: t("Not recorded"), out_of_spec: t("Out of specification"),
  raw_material: t("Raw material"), ok: t("In stock"), low: t("Low stock"), out: t("Out of stock"),
};
export const label = (key?: string | null) => (key ? (LABELS[key] ?? t(key.charAt(0).toUpperCase() + key.slice(1).replaceAll("_", " "))) : "–");

const TONES: Record<string, Tone> = {
  draft: "neutral", planned: "info", in_progress: "info", quality_check: "warn", completed: "good", blocked: "bad",
  pending: "neutral", passed: "good", failed: "bad", requires_review: "warn",
  ok: "good", low: "warn", out: "bad", expected: "info", released: "good", quarantine: "warn", rejected: "bad",
  active: "good", development: "info", discontinued: "neutral", in_review: "warn", approved: "good", archived: "neutral",
  open: "bad", investigating: "warn", resolved: "good", done: "good", minor: "neutral", major: "warn", critical: "bad", high: "warn", medium: "neutral",
  success: "good", partial: "warn", receipt: "good", consumption: "neutral", adjustment: "info", scrap: "bad",
};
export const toneOf = (key: string): Tone => TONES[key] ?? "neutral";
export const TONE_TEXT: Record<Tone, string> = { neutral: "text-ink", good: "text-good", warn: "text-warn", bad: "text-bad", info: "text-info" };
