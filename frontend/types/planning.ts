import type { BatchStatus } from "@/types";

export interface ForecastPoint { start: string; label: string; units: number | null; forecast: number | null; low: number | null; high: number | null }
export type Method = "average" | "smoothing" | "trend";
export interface ForecastEvent { day: string; kind: "batch" | "delivery" | "expiry"; label: string; quantity: number }
export interface MaterialForecast {
  id: number; name: string; sku: string; unit: string; min_stock: number; usable: number; daily: number; supplier_id: number | null; supplier_name: string | null; lead_time_days: number;
  levels: number[]; stockout: string | null; missing: number; below_min: string | null; wasted: number; wasted_value: number; events: ForecastEvent[]; enough_history: boolean;
  order: { quantity: number; cost: number; before: string; arrives: string } | null;
}
export interface BatchForecast {
  id: number; batch_number: string; product: string; status: BatchStatus; planned_start: string; planned_end: string; predicted_end: string; predicted_late: number;
  steps_left: number; expected_units: number; uncertain: boolean;
}
export interface Forecast {
  days: number; demand: number; delay: number;
  kpis: {
    next_units: number; last_units: number; planned_units: number; load_rate: number | null; on_time_rate: number | null; late_batches: number; open_batches: number; stockouts: number; materials: number;
    first_stockout: string | null; order_budget: number; orders: number; waste_value: number; waste_lots: number; error_rate: number | null;
  };
  volume: { points: ForecastPoint[]; method: Method; error: number; error_rate: number | null; tested: number; block_days: number; errors: Record<Method, number> };
  batches: BatchForecast[]; materials: MaterialForecast[];
}

export type AgentKey = "purchasing" | "planning" | "quality" | "suppliers" | "expiry";
export interface AgentRun { id: number; agent: AgentKey; trigger: "manual" | "schedule"; ok: boolean; checked: number; created: number; started_at: string; ms: number; by: string | null; trace: { text: string; count: number }[] }
export interface Agent { key: AgentKey; enabled: boolean; interval_minutes: number; last_run_at: string | null; next_run_at: string | null; pending: number; last_run: AgentRun | null }
export interface Proposal {
  id: number; agent: AgentKey; kind: string; status: "pending" | "approved" | "rejected" | "outdated"; severity: "critical" | "high" | "medium"; title: string; reason: string; effect: string; lines: string[];
  message: { to: string; subject: string; body: string } | null; evidence: { type: string; id: number; label: string; href: string }[]; value: number | null; created_at: string; updated_at: string;
  decided_at: string | null; decided_by: string | null; note: string;
}
export interface Automation {
  kpis: { pending: number; critical: number; order_value: number; approved: number; rejected: number; approval_rate: number | null; runs: number; checked: number };
  agents: Agent[]; proposals: Proposal[]; decided: Proposal[]; runs: AgentRun[];
}

export interface RecallLot {
  id: number; lot_number: string; status: string; material_id: number; material: string; unit: string; supplier: string | null;
  received_date: string | null; expiry_date: string | null; certificate_ref: string; remaining: number;
}
export interface RecallChoice extends RecallLot { batches: number; released: number }
export interface RecallBatch {
  id: number; batch_number: string; status: string; released: boolean; consumed: number; client: string; units: number; completed_at: string | null;
  product: { id: number; reference: string; name: string; category: string };
}
export interface Recall {
  lot: RecallLot; batches: RecallBatch[]; clients: { name: string; units: number; batches: number }[];
  kpis: { batches: number; released_batches: number; released_units: number; held_batches: number; held_units: number; products: number; clients: number };
}
