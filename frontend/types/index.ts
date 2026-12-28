export type Tone = "neutral" | "good" | "warn" | "bad" | "info";
export type Category = "skincare" | "haircare" | "dermocosmetics";
export type BatchStatus = "draft" | "planned" | "in_progress" | "quality_check" | "completed" | "blocked";
export type InspectionStatus = "pending" | "passed" | "failed" | "requires_review";
export type FormulationStatus = "draft" | "in_review" | "approved" | "archived";
export type LotStatus = "expected" | "released" | "quarantine" | "rejected";
export type NCStatus = "open" | "investigating" | "resolved";
export type Severity = "minor" | "major" | "critical";

export interface Page<T> { items: T[]; total: number; page: number; size: number }
export interface UserRef { id: number; full_name: string; job_title: string }
export interface User extends UserRef { email: string; role: "admin" | "manager"; is_active: boolean; last_login_at: string | null }
export interface Activity { id: number; action: string; entity_type: string; entity_id: number | null; description: string; created_at: string; user: UserRef | null }

export interface Forecast { available: boolean; average_daily: number | null; days_of_cover: number | null; projected_stockout: string | null; basis: string }
export interface Material {
  id: number; sku: string; name: string; inci_name: string; category: string; unit: string; min_stock: number; unit_cost: number;
  storage_conditions: string; description: string; supplier_id: number | null; supplier_name: string | null; usable: number; on_hand: number;
  expired: number; next_expiry: string | null; open_lots: number; state: "ok" | "low" | "out"; stock_value: number; days_of_cover: number | null;
}
export interface MaterialRef { id: number; sku: string; name: string; unit: string }
export interface Lot {
  id: number; lot_number: string; status: LotStatus; quantity_ordered: number; quantity_remaining: number; expected_date: string;
  received_date: string | null; expiry_date: string | null; certificate_ref: string; supplier: { id: number; code: string; name: string } | null;
}
export interface LotAlert extends Lot { material: MaterialRef }
export interface MaterialDetail extends Material { forecast: Forecast; lots: Lot[] }
export interface Movement {
  id: number; movement_type: "receipt" | "consumption" | "adjustment" | "scrap"; quantity: number; note: string; occurred_at: string;
  lot: { id: number; lot_number: string }; batch: { id: number; batch_number: string } | null; user: UserRef | null;
}
export interface LotUsage { batch_id: number; batch_number: string; product_name: string; status: BatchStatus; quantity_consumed: number }
export interface InventoryAlerts { low_stock: Material[]; expiring: LotAlert[]; expired: LotAlert[]; overdue_deliveries: LotAlert[] }

export interface Supplier {
  id: number; code: string; name: string; country: string; city: string; contact_name: string; email: string; phone: string; specialty: string;
  lead_time_days: number; is_active: boolean; odoo_id: number | null; material_count: number;
  performance: { deliveries: number; received: number; late: number; overdue: number; rejected: number; on_time_rate: number | null; average_delay_days: number | null };
}
export interface SupplierDetail extends Supplier { materials: MaterialRef[]; recent_deliveries: LotAlert[] }

export interface Doc { id: number; title: string; doc_type: string; file_name: string; mime_type: string; size_bytes: number; created_at: string; uploaded_by: UserRef | null }
export interface Ingredient { id: number; percentage: number; phase: string; function: string; material: MaterialRef & { inci_name: string; is_utility: boolean } }
export interface Formulation {
  id: number; product_id: number; version: number; status: FormulationStatus; revision_notes: string; created_at: string; author: UserRef | null;
  ingredients: Ingredient[]; total_percentage: number;
}
export interface Product {
  id: number; reference: string; name: string; category: Category; status: "active" | "development" | "discontinued";
  development_stage: "brief" | "formulation" | "stability" | "scale_up" | "launched"; client_brand: string; description: string; unit_size_g: number;
  launch_date: string | null; created_at: string; responsible: UserRef | null; odoo_id: number | null; current_version: number | null;
  current_version_status: FormulationStatus | null;
}
export interface ProductDetail extends Product { formulations: Formulation[]; documents: Doc[]; activity: Activity[] }

export interface Batch {
  id: number; batch_number: string; order_number: string; status: BatchStatus;
  product: { id: number; reference: string; name: string; category: Category; client_brand: string; unit_size_g: number };
  planned_quantity: number; actual_quantity: number | null; planned_start: string; planned_end: string; started_at: string | null; completed_at: string | null;
  production_line: string; operator: UserRef | null; delay_cause: string | null; block_reason: string; blocked_at: string | null; progress: number;
  days_late: number; current_step: string | null; steps_done: number;
}
export interface Step { id: number; sequence: number; name: string; status: "pending" | "in_progress" | "done" | "blocked"; started_at: string | null; completed_at: string | null; operator: UserRef | null; notes: string }
export interface BatchDetail extends Batch {
  formulation_version: number; due_date: string; steps: Step[]; inspections: Inspection[]; non_conformities: NonConformity[]; documents: Doc[]; activity: Activity[];
  materials: { id: number; material: MaterialRef; lot: Lot | null; quantity_planned: number; quantity_consumed: number }[];
  shortages: { material_id: number; sku: string; name: string; unit: string; needed: number; available: number }[];
  allowed_transitions: BatchStatus[];
}
export interface TraceLot {
  lot_id: number; lot_number: string; lot_status: LotStatus; material_id: number; material_name: string; inci_name: string; sku: string; unit: string;
  quantity_consumed: number; supplier: string | null; received_date: string | null; expiry_date: string | null; certificate_ref: string; other_batches: string[];
}
export interface TraceEvent { at: string; kind: "material" | "plan" | "production" | "quality" | "issue" | "release"; title: string; detail: string; tone: Tone }
export interface Traceability {
  batch_id: number; batch_number: string; status: BatchStatus; product_name: string; product_reference: string; client_brand: string;
  formulation_version: number; order_number: string; complete: boolean; lots: TraceLot[]; events: TraceEvent[];
}

export interface Inspection {
  id: number; reference: string; batch: { id: number; batch_number: string; product_name: string }; test_category: string; test_name: string; unit: string;
  expected_min: number | null; expected_max: number | null; measured_value: number | null; status: InspectionStatus; comments: string;
  inspector: UserRef | null; inspected_at: string; validated_by: UserRef | null; validated_at: string | null;
}
export interface CorrectiveAction { id: number; description: string; due_date: string; status: "open" | "in_progress" | "done"; completed_at: string | null; owner: UserRef | null }
export interface NonConformity {
  id: number; reference: string; batch: { id: number; batch_number: string; product_name: string }; inspection_id: number | null; inspection_reference: string | null;
  category: string; severity: Severity; status: NCStatus; description: string; resolution: string; detected_at: string; resolved_at: string | null;
  reported_by: UserRef | null; actions: CorrectiveAction[];
}
export interface QualityKpis {
  pending: number; requires_review: number; pass_rate: number | null; decided: number; open_non_conformities: number; critical_open: number;
  overdue_actions: number; average_resolution_days: number | null;
}

export interface Evidence { type: string; id: number; label: string; href: string }
export interface Risk { severity: "critical" | "high" | "medium"; code: string; title: string; cause: string; impact: string; action: string; evidence: Evidence[] }
export type VolumePoint = { period: string; label: string; units: number; planned: number; batches: number } & Record<Category, number>;
export type QualityPoint = { period: string; label: string; pass_rate: number | null } & Record<InspectionStatus, number>;
export interface Consumption { series: string[]; points: ({ period: string; label: string } & Record<string, number | string>)[]; ranking: { material: string; quantity: number; value: number }[] }
export interface NCCount { category: string; minor: number; major: number; critical: number; total: number }
export interface StockLevel { id: number; name: string; unit: string; usable: number; min_stock: number; state: "ok" | "low" | "out"; ratio: number | null; days_of_cover: number | null }
export type KpiKey = "monthly_units" | "active_batches" | "critical_stock" | "pending_checks" | "stock_value";
export interface Dashboard {
  kpi_history: { days: string[] } & Record<KpiKey, number[]>;
  generated_at: string; start: string; end: string; category: Category | null;
  kpis: {
    total_products: number; products_in_development: number; active_batches: number; blocked_batches: number; stock_value: number; expired_value: number;
    pending_checks: number; requires_review: number; pass_rate: number | null; critical_stock: number; critical_risks: number; monthly_units: number;
    previous_monthly_units: number; monthly_batches: number;
  };
  production_volume: VolumePoint[]; status_distribution: { status: BatchStatus; count: number; units: number }[]; consumption: Consumption;
  quality_results: QualityPoint[]; non_conformities: NCCount[]; stock_levels: StockLevel[]; risks: Risk[]; deadlines: Batch[]; activities: Activity[];
}
export interface ProductionKpis { units: number; batches: number; yield_rate: number | null; on_time_rate: number | null; cycle_days: number | null; pass_rate?: number | null }
export interface Analytics {
  start: string; end: string; kpis: ProductionKpis; previous_kpis: ProductionKpis; production: VolumePoint[];
  trends: { period: string; label: string; on_time_rate: number | null; cycle_days: number | null; yield_rate: number | null }[];
  products: { product: string; category: Category; units: number; batches: number; yield_rate: number; on_time_rate: number }[];
  consumption: Consumption; quality: QualityPoint[]; non_conformities: NCCount[];
  delay_causes: { cause: string; batches: number; days_lost: number; refs: { id: number; batch_number: string; days_late: number; status: string }[] }[];
  suppliers: Supplier[];
}

export interface AIPayload {
  answer: string; language: "en" | "fr"; figures: { label: string; value: number | string | null; unit: string; tone: Tone }[];
  tables: { tool: string; columns: { key: string; label: string }[]; rows: Record<string, string | number | null>[] }[];
  charts: { title: string; unit: string; target?: number; data: { label: string; value: number }[] }[];
  risks: Risk[]; links: { label: string; href: string }[]; recommendations: { text: string; origin: "llm" | "rules" }[]; sources: string[]; follow_ups: string[];
  generated_at: string; provider: { name: "ollama" | "demo"; model: string | null; routing: "llm" | "rules"; narrative: "llm" | "template"; note: string };
  tools: { name: string; arguments: Record<string, unknown>; rows: number; ms: number; ok: boolean }[];
}
export interface Conversation { id: number; title: string; updated_at: string }
export interface AIMessage { id: number; role: "user" | "assistant"; content: string; payload: AIPayload | null; created_at: string }
export interface AIStatus { provider: "ollama" | "demo"; model: string | null; configured_model: string; suggestions: Record<"en" | "fr", string[]>; tools: { name: string; description: string }[] }

export interface OdooSettings { mode: "demo" | "odoo"; url: string; database: string; username: string; has_secret: boolean; last_test_at: string | null; last_test_ok: boolean | null; last_test_message: string; last_sync_at: string | null }
export interface SyncLog {
  id: number; run_id: string; mode: string; model: string; direction: string; status: "success" | "partial" | "failed"; records_read: number; records_created: number;
  records_updated: number; message: string; started_at: string; finished_at: string; triggered_by: UserRef | null;
}
export interface SyncRun { run_id: string; mode: string; ok: boolean; created: number; updated: number; logs: SyncLog[] }
export interface SearchHit { type: string; title: string; subtitle: string; href: string }
