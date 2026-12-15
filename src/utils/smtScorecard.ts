import type { KpiRecord, KpiStatus } from '../types/dashboard';
import { KPI_BASELINE_LOOKUP } from '../data/dktData';

export type ScorecardRowStatus = 'Met' | 'Off target' | 'No data';

export interface SmtScorecardRow {
  code: string;
  functionGroup: 'LOGISTICS & INVENTORY' | 'PROCUREMENT' | 'REGULATORY AFFAIRS' | 'MIS / IT';
  kpi: string;
  shortKpi: string;
  freq: 'M' | 'Q';
  target: string;
  actual: string;
  status: ScorecardRowStatus;
  kpiStatus: KpiStatus;
  trendSeries: number[];
  trendDeltaPct: number;
}

export interface FunctionBreakdown {
  functionGroup: SmtScorecardRow['functionGroup'];
  shortLabel: string;
  met: number;
  offTarget: number;
  noData: number;
  total: number;
}

export interface SmtScorecardSummary {
  rows: SmtScorecardRow[];
  metCount: number;
  offTargetCount: number;
  noDataCount: number;
  reportedCount: number;
  hitRatePct: number;
  byFunction: FunctionBreakdown[];
}

export const SMT_FUNCTION_ORDER: Array<{
  key: SmtScorecardRow['functionGroup'];
  shortLabel: string;
}> = [
  { key: 'LOGISTICS & INVENTORY', shortLabel: 'Logistics' },
  { key: 'PROCUREMENT', shortLabel: 'Procurement' },
  { key: 'REGULATORY AFFAIRS', shortLabel: 'Regulatory' },
  { key: 'MIS / IT', shortLabel: 'MIS / IT' },
];

/**
 * Operations KPI Scorecard (Nov 2026 MTD / Q4 2026) with MIS/IT status updated
 * from No data to latest reported values: 80%, 85%, 85%, 1hr up to 2hrs, and 95%.
 */
export const SMT_REFERENCE_SCORECARD_ROWS: Array<
  Omit<SmtScorecardRow, 'kpiStatus' | 'trendSeries' | 'trendDeltaPct'>
> = [
  // LOGISTICS & INVENTORY (5)
  {
    code: 'K1',
    functionGroup: 'LOGISTICS & INVENTORY',
    kpi: 'A-item stock-out days (EC, Condom, S-Kit)',
    shortKpi: 'A-item stock-out days',
    freq: 'M',
    target: '0 days',
    actual: '0 days',
    status: 'Met',
  },
  {
    code: 'K2',
    functionGroup: 'LOGISTICS & INVENTORY',
    kpi: 'A-item forecast accuracy',
    shortKpi: 'A-item forecast accuracy',
    freq: 'M',
    target: '≥75%',
    actual: '67%',
    status: 'Off target',
  },
  {
    code: 'K3',
    functionGroup: 'LOGISTICS & INVENTORY',
    kpi: 'On-time delivery',
    shortKpi: 'On-time delivery',
    freq: 'M',
    target: '≥95%',
    actual: '90%',
    status: 'Off target',
  },
  {
    code: 'K11',
    functionGroup: 'LOGISTICS & INVENTORY',
    kpi: 'Inventory accuracy',
    shortKpi: 'Inventory accuracy',
    freq: 'M',
    target: '100%',
    actual: '100%',
    status: 'Met',
  },
  {
    code: 'K12',
    functionGroup: 'LOGISTICS & INVENTORY',
    kpi: 'Expiry / wastage rate (write-off)',
    shortKpi: 'Expiry / write-off rate',
    freq: 'Q',
    target: '<2%',
    actual: '0%',
    status: 'Met',
  },
  // PROCUREMENT (5)
  {
    code: 'K4',
    functionGroup: 'PROCUREMENT',
    kpi: 'Foreign procurement lead time (avg)',
    shortKpi: 'Foreign lead time (avg)',
    freq: 'Q',
    target: '≤90 days',
    actual: '104 days',
    status: 'Off target',
  },
  {
    code: 'K5',
    functionGroup: 'PROCUREMENT',
    kpi: 'Logistics cost ratio (in + outbound)',
    shortKpi: 'Logistics cost ratio',
    freq: 'M',
    target: '≤5%',
    actual: '5.5%',
    status: 'Off target',
  },
  {
    code: 'K13',
    functionGroup: 'PROCUREMENT',
    kpi: 'Local procurement lead time (avg)',
    shortKpi: 'Local lead time (avg)',
    freq: 'M',
    target: '≤30 days',
    actual: '27 days',
    status: 'Met',
  },
  {
    code: 'K14',
    functionGroup: 'PROCUREMENT',
    kpi: 'Supplier performance evaluation',
    shortKpi: 'Supplier evaluation',
    freq: 'Q',
    target: '4 times',
    actual: 'Not done',
    status: 'Off target',
  },
  {
    code: 'K15',
    functionGroup: 'PROCUREMENT',
    kpi: 'Request vs procured match',
    shortKpi: 'Request vs procured match',
    freq: 'Q',
    target: '100%',
    actual: '100%',
    status: 'Met',
  },
  // REGULATORY AFFAIRS (5)
  {
    code: 'K6',
    functionGroup: 'REGULATORY AFFAIRS',
    kpi: 'Valid product registrations',
    shortKpi: 'Valid registrations',
    freq: 'M',
    target: '100%',
    actual: '85%',
    status: 'Off target',
  },
  {
    code: 'K7',
    functionGroup: 'REGULATORY AFFAIRS',
    kpi: 'GDP compliance / CAPA / SOP',
    shortKpi: 'GDP / CAPA / SOP',
    freq: 'M',
    target: '≥95% / ≥90% / 100%',
    actual: '74%',
    status: 'Off target',
  },
  {
    code: 'K8',
    functionGroup: 'REGULATORY AFFAIRS',
    kpi: 'Marketing clearance time',
    shortKpi: 'Marketing clearance time',
    freq: 'M',
    target: '≤30 days',
    actual: '60 days',
    status: 'Off target',
  },
  {
    code: 'K16',
    functionGroup: 'REGULATORY AFFAIRS',
    kpi: 'Import permit acquisition timeliness',
    shortKpi: 'Import permit timeliness',
    freq: 'M',
    target: '100%',
    actual: '—',
    status: 'No data',
  },
  {
    code: 'K17',
    functionGroup: 'REGULATORY AFFAIRS',
    kpi: 'CAPA implementation rate',
    shortKpi: 'CAPA implementation',
    freq: 'M',
    target: '≥90%',
    actual: 'Not done',
    status: 'Off target',
  },
  // MIS / IT (5) — Updated with latest reported actuals
  {
    code: 'K9',
    functionGroup: 'MIS / IT',
    kpi: 'SAP uptime',
    shortKpi: 'SAP uptime',
    freq: 'M',
    target: '≥99%',
    actual: '80%',
    status: 'Off target',
  },
  {
    code: 'K10',
    functionGroup: 'MIS / IT',
    kpi: 'POS-SAP synchronization',
    shortKpi: 'POS-SAP sync',
    freq: 'M',
    target: '≥95%',
    actual: '85%',
    status: 'Off target',
  },
  {
    code: 'K18',
    functionGroup: 'MIS / IT',
    kpi: 'Transaction accuracy',
    shortKpi: 'Transaction accuracy',
    freq: 'M',
    target: '≥99.5%',
    actual: '85%',
    status: 'Off target',
  },
  {
    code: 'K19',
    functionGroup: 'MIS / IT',
    kpi: 'IT incident resolution time',
    shortKpi: 'IT incident resolution',
    freq: 'M',
    target: '≤24 hours',
    actual: '1hr up to 2hrs',
    status: 'Met',
  },
  {
    code: 'K20',
    functionGroup: 'MIS / IT',
    kpi: 'User access compliance',
    shortKpi: 'User access compliance',
    freq: 'M',
    target: '100%',
    actual: '95%',
    status: 'Off target',
  },
];

export function buildSmtScorecardSummary(
  mode: 'reference' | 'live',
  liveKpis: KpiRecord[],
  userUpdatedCodes?: string[]
): SmtScorecardSummary {
  const liveMap = Object.fromEntries(liveKpis.map((k) => [k.code, k]));
  const updatedSet = new Set(userUpdatedCodes ?? []);

  const rows: SmtScorecardRow[] = SMT_REFERENCE_SCORECARD_ROWS.map((refRow) => {
    const baseline = KPI_BASELINE_LOOKUP[refRow.code];
    const live = liveMap[refRow.code];
    const baseTrendSeries = live?.trendSeries ?? baseline?.trendSeries ?? [];
    const baseTrendDelta = live?.trendDeltaPct ?? baseline?.trendDeltaPct ?? 0;
    const baseKpiStatus: KpiStatus =
      refRow.status === 'Met'
        ? 'On Track'
        : refRow.status === 'No data'
        ? 'Pending'
        : baseline?.status === 'Watch'
        ? 'Watch'
        : 'At Risk';

    const shouldUseLive = mode === 'live' || updatedSet.has(refRow.code);
    if (!shouldUseLive || !live) {
      return {
        ...refRow,
        kpiStatus: baseKpiStatus,
        trendSeries: baseTrendSeries,
        trendDeltaPct: baseTrendDelta,
      };
    }

    const isMissing =
      live.status === 'Pending' ||
      !live.actualRaw ||
      live.actualRaw === 'Pending' ||
      live.actualRaw === '—';
    const isNotDone = /^not done$/i.test(live.actualRaw);
    const status: ScorecardRowStatus = isNotDone
      ? 'Off target'
      : isMissing
      ? 'No data'
      : live.status === 'On Track'
      ? 'Met'
      : 'Off target';
    return {
      ...refRow,
      actual:
        isMissing && !isNotDone
          ? '—'
          : refRow.code === 'K1' && live.actualRaw === '0%'
          ? '0 days'
          : live.actualRaw,
      status,
      kpiStatus: live.status,
      trendSeries: live.trendSeries,
      trendDeltaPct: live.trendDeltaPct,
    };
  });

  const metCount = rows.filter((r) => r.status === 'Met').length;
  const offTargetCount = rows.filter((r) => r.status === 'Off target').length;
  const noDataCount = rows.filter((r) => r.status === 'No data').length;
  const reportedCount = metCount + offTargetCount;
  const hitRatePct = reportedCount > 0 ? Math.round((metCount / reportedCount) * 100) : 0;

  const byFunction: FunctionBreakdown[] = SMT_FUNCTION_ORDER.map(({ key, shortLabel }) => {
    const items = rows.filter((r) => r.functionGroup === key);
    return {
      functionGroup: key,
      shortLabel,
      met: items.filter((r) => r.status === 'Met').length,
      offTarget: items.filter((r) => r.status === 'Off target').length,
      noData: items.filter((r) => r.status === 'No data').length,
      total: items.length,
    };
  });

  return {
    rows,
    metCount,
    offTargetCount,
    noDataCount,
    reportedCount,
    hitRatePct,
    byFunction,
  };
}
