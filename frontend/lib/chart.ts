import type { BatchStatus, Category, InspectionStatus, Severity } from "@/types";

/** Defined in globals.css for both themes. Validated for contrast and colour-blind separation on each surface. Colours follow the entity, never its rank. */
export const SERIES = [1, 2, 3, 4, 5].map((n) => `var(--color-chart-${n})`);
export const OTHER = "var(--color-calm-2)";
export const CATEGORY_COLOR: Record<Category, string> = { skincare: SERIES[0], haircare: SERIES[1], dermocosmetics: SERIES[2] };
export const STATUS_COLOR: Record<BatchStatus, string> = {
  draft: "var(--color-idle)", planned: "var(--color-calm)", in_progress: "var(--color-chart-5)", quality_check: "var(--color-caution)", completed: "var(--color-chart-1)", blocked: "var(--color-critical)",
};
export const INSPECTION_COLOR: Record<InspectionStatus, string> = { passed: "var(--color-chart-1)", failed: "var(--color-critical)", requires_review: "var(--color-caution)", pending: "var(--color-idle)" };
export const SEVERITY_COLOR: Record<Severity, string> = { minor: "var(--color-minor)", major: "var(--color-major)", critical: "var(--color-critical)" };
export const AXIS = { stroke: "transparent", tick: { fill: "var(--color-axis)", fontSize: 12 }, tickLine: false, axisLine: false } as const;
export const GRID = { stroke: "var(--color-grid)", vertical: false } as const;
