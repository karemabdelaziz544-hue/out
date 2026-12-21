/**
 * Single source of truth for verified public company metrics on `/about`.
 *
 * Leave every value as `null` until verified figures are approved.
 * The metrics band hides completely when all three numeric metrics are `null`.
 */

export interface CompanyMetricsConfig {
  yearsOfExperience: number | null;
  clearedShipments: number | null;
  portsCount: number | null;
  portsList: readonly string[] | null;
}

export const companyMetrics: CompanyMetricsConfig = {
  yearsOfExperience: null,
  clearedShipments: null,
  portsCount: null,
  portsList: null,
};

export interface VisibleCompanyMetricItem {
  key: "yearsOfExperience" | "clearedShipments" | "portsCount";
  label: string;
  value: number;
}

export function getVisibleCompanyMetrics(
  metrics: CompanyMetricsConfig = companyMetrics,
): {
  items: VisibleCompanyMetricItem[];
  portsList: readonly string[] | null;
  shouldRenderBand: boolean;
} {
  const items: VisibleCompanyMetricItem[] = [];

  if (metrics.yearsOfExperience !== null && Number.isFinite(metrics.yearsOfExperience)) {
    items.push({
      key: "yearsOfExperience",
      label: "سنوات الخبرة",
      value: metrics.yearsOfExperience,
    });
  }

  if (metrics.clearedShipments !== null && Number.isFinite(metrics.clearedShipments)) {
    items.push({
      key: "clearedShipments",
      label: "عدد الشحنات المخلصة",
      value: metrics.clearedShipments,
    });
  }

  if (metrics.portsCount !== null && Number.isFinite(metrics.portsCount)) {
    items.push({
      key: "portsCount",
      label: "الموانئ",
      value: metrics.portsCount,
    });
  }

  const cleanPortsList =
    metrics.portsList && metrics.portsList.length > 0
      ? metrics.portsList.map((p) => p.trim()).filter(Boolean)
      : [];

  return {
    items,
    portsList: cleanPortsList.length > 0 ? cleanPortsList : null,
    shouldRenderBand: items.length > 0,
  };
}
