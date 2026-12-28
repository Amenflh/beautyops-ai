import { t } from "@/lib/i18n";
import type { SyncLog } from "@/types";

export const MODEL: Record<string, string> = {
  "res.partner": t("Suppliers"), "product.template": t("Products"), "product.product": t("Product variants"), "stock.quant": t("Stock levels"), "stock.lot": t("Lots"),
  "mrp.production": t("Manufacturing orders"), "purchase.order": t("Purchase orders"), "quality.check": t("Quality checks"), connection: t("Connection"),
};

export interface Run { id: string; mode: string; push: boolean; at: string; by: string | null; logs: SyncLog[]; failed: boolean; read: number; created: number; updated: number }

/** The API returns one line per model. A run is the set of lines written by one click. */
export function runsOf(logs: SyncLog[]): Run[] {
  const groups = new Map<string, SyncLog[]>();
  for (const log of logs) groups.set(log.run_id, [...(groups.get(log.run_id) ?? []), log]);
  const sum = (rows: SyncLog[], key: "records_read" | "records_created" | "records_updated") => rows.reduce((n, r) => n + r[key], 0);
  return [...groups].map(([id, rows]) => ({
    id, mode: rows[0].mode, push: rows[0].direction === "push", at: rows[0].started_at, by: rows[0].triggered_by?.full_name ?? null, logs: [...rows].sort((a, b) => a.id - b.id),
    failed: rows.some((r) => r.status === "failed"), read: sum(rows, "records_read"), created: sum(rows, "records_created"), updated: sum(rows, "records_updated"),
  }));
}
