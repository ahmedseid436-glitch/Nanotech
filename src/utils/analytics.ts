import type {
  DepartmentCompositeRow,
  DepartmentKey,
  KpiFormulaSpec,
  KpiHistoricalPoint,
  KpiQuarterlyForecast,
  KpiRecord,
  KpiStatus,
  MonthlySpendPoint,
  MonthlyTrajectoryPoint,
  ProcurementOrder,
  RoutineTaskRecord,
  ShipmentStageIndex,
  StockSku,
} from '../types/dashboard';

export const SHIPMENT_STAGES: readonly string[] = [
  'Plan / LC',
  'PO Issued',
  'In Transit',
  'At Port',
  'To DKT Central WH',
  'Received',
];

export const POLICY_MIN_MOS = 5;
export const POLICY_MAX_MOS = 12;
export const CRITICAL_MOS_THRESHOLD = 2;

export function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

/**
 * Splits a single CSV line handling quoted values containing commas.
 */
export function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

export function normalizeTextArtifact(text: string): string {
  return text
    .replace(/\uFEFF/g, '')
    .replace(/PiplineTracking/gi, 'Pipeline Tracking')
    .replace(/Procurment/gi, 'Procurement')
    .replace(/60\s*Dyas/gi, '60 Days')
    .replace(/&/g, ' & ')
    .replace(/\s*\/\s*/g, ' / ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractNumericValue(raw: string): number | null {
  const cleaned = raw.trim();
  if (!cleaned || /^not done$/i.test(cleaned) || /^tbd/i.test(cleaned)) {
    return null;
  }
  // Handle ranges like "1-2hrs" or "1hr up to 2hrs" -> midpoint 1.5
  const rangeMatch = cleaned.match(
    /(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)?\s*(?:-|to|up\s+to)\s*(\d+(?:\.\d+)?)/i
  );
  if (rangeMatch) {
    return (parseFloat(rangeMatch[1]) + parseFloat(rangeMatch[2])) / 2;
  }
  const numMatch = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!numMatch) return null;
  return parseFloat(numMatch[0]);
}

export function computeKpiAchievementAndStatus(
  code: string,
  actualRaw: string,
  targetRaw: string
): { achievementPct: number | null; status: KpiStatus; actualNumeric: number | null } {
  const actual = extractNumericValue(actualRaw);
  if (actual === null) {
    return { achievementPct: null, status: 'Pending', actualNumeric: null };
  }

  const parsedTarget = extractNumericValue(targetRaw);

  // Exact DKT Ethiopia Corporate KPI formulas (K1-K10) and Process KPIs (K11-K20),
  // dynamically honoring edited 2027 SLA targets while preserving default SLAs as fallbacks.
  switch (code) {
    case 'K1': {
      // A-Item Stock-out Days (EC, Condom & S-Kit): Target measured in Days (default 0 Days),
      // while preserving % compatibility for legacy CSV snapshots containing "%".
      const targetNum = Math.max(0, parsedTarget ?? 0);
      const excess = Math.max(0, actual - targetNum);
      if (targetRaw.includes('%')) {
        const ach = actual <= targetNum ? 100 : Math.max(0, Math.round(100 - excess * 10.48));
        const status: KpiStatus =
          actual <= targetNum ? 'On Track' : excess < 5 ? 'Watch' : 'At Risk';
        return { achievementPct: ach, status, actualNumeric: actual };
      }
      if (actual <= targetNum) {
        return { achievementPct: 100, status: 'On Track', actualNumeric: actual };
      }
      const ach =
        targetNum > 0
          ? Math.max(0, Math.round((targetNum / actual) * 100))
          : Math.max(
              0,
              Math.round(
                100 - Math.min(100, excess <= 5 ? excess * 4 : 20 + ((excess - 5) / 150) * 80)
              )
            );
      const status: KpiStatus = excess <= 5 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K2': {
      // Forecast Accuracy: Default Target >=75%
      const targetNum = Math.max(1, parsedTarget ?? 75);
      const ach = Math.min(100, Math.round((actual / targetNum) * 100));
      const status: KpiStatus =
        actual >= targetNum ? 'On Track' : actual >= targetNum - 10 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K3': {
      // On-Time Delivery (Monthly): Default Target >=95%
      const targetNum = Math.max(1, parsedTarget ?? 95);
      const ach = Math.min(100, Math.round((actual / targetNum) * 100));
      const status: KpiStatus =
        actual >= targetNum ? 'On Track' : actual >= targetNum - 7 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K4': {
      // Foreign Procurement Lead Time: Default Target <=90 Days
      const targetNum = Math.max(1, parsedTarget ?? 90);
      const ach = actual <= targetNum ? 100 : Math.max(0, Math.round((targetNum / actual) * 100));
      const status: KpiStatus =
        actual <= targetNum ? 'On Track' : actual <= targetNum * 1.1 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K5': {
      // Logistics Cost Ratio: Default Target <=5%
      const targetNum = Math.max(0.1, parsedTarget ?? 5);
      const ach = actual <= targetNum ? 100 : Math.max(0, Math.round((targetNum / actual) * 100));
      const status: KpiStatus =
        actual <= targetNum ? 'On Track' : actual <= targetNum * 1.15 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K6': {
      // Valid Product Registrations: Default Target 100%
      const targetNum = Math.max(1, parsedTarget ?? 100);
      const ach = Math.min(100, Math.round((actual / targetNum) * 100));
      const status: KpiStatus =
        actual >= targetNum * 0.98
          ? 'On Track'
          : actual >= targetNum * 0.9
          ? 'Watch'
          : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K7': {
      // GDP Compliance / CAPA / SOP: Default Target >=95%
      const targetNum = Math.max(1, parsedTarget ?? 95);
      const ach = Math.min(100, Math.round((actual / targetNum) * 100));
      const status: KpiStatus =
        actual >= targetNum ? 'On Track' : actual >= targetNum - 10 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K8': {
      // Marketing Clearance Time: Default Target <=30 Days
      const targetNum = Math.max(1, parsedTarget ?? 30);
      const ach = actual <= targetNum ? 100 : Math.max(0, Math.round((targetNum / actual) * 100));
      const status: KpiStatus =
        actual <= targetNum ? 'On Track' : actual <= targetNum + 8 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K9': {
      // SAP Uptime: Default Target >=99%
      const targetNum = Math.max(1, parsedTarget ?? 99);
      const ach = Math.min(100, Math.round((actual / targetNum) * 100));
      const status: KpiStatus =
        actual >= targetNum ? 'On Track' : actual >= targetNum - 7 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K10': {
      // POS-SAP Synchronization: Default Target >=95%
      const targetNum = Math.max(1, parsedTarget ?? 95);
      const ach = Math.min(100, Math.round((actual / targetNum) * 100));
      const status: KpiStatus =
        actual >= targetNum ? 'On Track' : actual >= targetNum - 5 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K12': {
      // Expiry/Wastage Rate: Default Target <2%
      const targetNum = Math.max(0.1, parsedTarget ?? 2);
      const ach = actual < targetNum ? 100 : Math.max(0, Math.round((targetNum / actual) * 100));
      const status: KpiStatus =
        actual < targetNum ? 'On Track' : actual <= targetNum + 1 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K13': {
      // Local Procurement Lead Time: Default Target <=30 days
      const targetNum = Math.max(1, parsedTarget ?? 30);
      const ach = actual <= targetNum ? 100 : Math.max(0, Math.round((targetNum / actual) * 100));
      const status: KpiStatus =
        actual <= targetNum ? 'On Track' : actual <= targetNum + 5 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    case 'K19': {
      // IT Incident Resolution Time: Default Target <=24 Hours
      const targetNum = Math.max(0.5, parsedTarget ?? 24);
      const ach = actual <= targetNum ? 100 : Math.max(0, Math.round((targetNum / actual) * 100));
      const status: KpiStatus =
        actual <= targetNum ? 'On Track' : actual <= targetNum + 6 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
    default: {
      const targetNum = Math.max(0.1, parsedTarget ?? 100);
      const isLowerBetter = targetRaw.includes('≤') || targetRaw.includes('<');
      if (isLowerBetter) {
        const ach = actual <= targetNum ? 100 : Math.max(0, Math.round((targetNum / actual) * 100));
        const status: KpiStatus = ach >= 98 ? 'On Track' : ach >= 88 ? 'Watch' : 'At Risk';
        return { achievementPct: ach, status, actualNumeric: actual };
      }
      const ach = Math.min(100, Math.round((actual / targetNum) * 100));
      const status: KpiStatus = ach >= 98 ? 'On Track' : ach >= 88 ? 'Watch' : 'At Risk';
      return { achievementPct: ach, status, actualNumeric: actual };
    }
  }
}

const KPI_CODE_BY_INDEX = [
  'K1',
  'K2',
  'K3',
  'K11',
  'K12',
  'K4',
  'K5',
  'K13',
  'K14',
  'K15',
  'K6',
  'K7',
  'K8',
  'K16',
  'K17',
  'K9',
  'K10',
  'K18',
  'K19',
  'K20',
];

export function parseKpiCsv(csvText: string, baselineLookup: Record<string, KpiRecord>): KpiRecord[] {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return Object.values(baselineLookup);
  }

  const parsed: KpiRecord[] = [];
  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < 9) continue;

    const code = KPI_CODE_BY_INDEX[i - 1] ?? `K${i}`;
    const ref = baselineLookup[code];
    const deptRaw = cols[0].toUpperCase().trim() as DepartmentKey;
    const typeRaw = cols[1].toUpperCase().trim() === 'CORPORATE' ? 'CORPORATE' : 'PROCESS';
    const rawName = normalizeTextArtifact(cols[2]);
    const freq = cols[3].toLowerCase().includes('quarter') ? 'Quarterly' : 'Monthly';
    const baseline = normalizeTextArtifact(cols[4]);
    const target = normalizeTextArtifact(cols[5]);
    let actualRaw = normalizeTextArtifact(cols[6]);
    if (!actualRaw) actualRaw = 'Pending';
    if (/^\d+$/.test(actualRaw) && target.includes('%')) {
      actualRaw = `${actualRaw}%`;
    }
    const dataSource = normalizeTextArtifact(cols[7]);
    const owner = normalizeTextArtifact(cols[8]);
    const executiveAccountable = normalizeTextArtifact(cols[9] || 'Head of Operations');
    const remark = normalizeTextArtifact(cols[10] || '');

    const computed = computeKpiAchievementAndStatus(code, actualRaw, target);

    parsed.push({
      code,
      department: deptRaw,
      type: typeRaw,
      name: ref?.name ?? rawName,
      frequency: freq,
      baseline,
      target,
      actualRaw,
      actualNumeric: computed.actualNumeric,
      achievementPct: computed.achievementPct,
      trendDeltaPct: ref?.trendDeltaPct ?? 0,
      trendSeries: ref?.trendSeries
        ? [...ref.trendSeries.slice(0, -1), computed.achievementPct ?? ref.trendSeries[ref.trendSeries.length - 1]]
        : [computed.achievementPct ?? 0],
      status: computed.status,
      approval: ref?.approval ?? 'Pending Verification',
      verifiedBy: ref?.verifiedBy,
      dataSource,
      owner,
      executiveAccountable,
      remark,
    });
  }

  return parsed;
}

export interface ExecutiveSummaryMetrics {
  corporateMeanPct: number;
  allTrackedMeanPct: number;
  corporateTotal: number;
  corporateOnTrack: number;
  corporateWatch: number;
  corporateAtRisk: number;
  allTotal: number;
  allOnTrack: number;
  allWatch: number;
  allAtRisk: number;
  allPending: number;
  criticalCorporateKpis: KpiRecord[];
}

export function computeExecutiveSummary(kpis: KpiRecord[]): ExecutiveSummaryMetrics {
  const corporate = kpis.filter((k) => k.type === 'CORPORATE');
  const corpScored = corporate.filter((k) => k.achievementPct !== null);
  const corpMean =
    corpScored.length > 0
      ? round1(corpScored.reduce((acc, k) => acc + (k.achievementPct ?? 0), 0) / corpScored.length)
      : 0;

  const allScored = kpis.filter((k) => k.achievementPct !== null);
  const allMean =
    allScored.length > 0
      ? round1(
          kpis.reduce((acc, k) => acc + (k.achievementPct ?? 0), 0) / kpis.length
        )
      : 0;

  return {
    corporateMeanPct: corpMean,
    allTrackedMeanPct: allMean,
    corporateTotal: corporate.length,
    corporateOnTrack: corporate.filter((k) => k.status === 'On Track').length,
    corporateWatch: corporate.filter((k) => k.status === 'Watch').length,
    corporateAtRisk: corporate.filter((k) => k.status === 'At Risk').length,
    allTotal: kpis.length,
    allOnTrack: kpis.filter((k) => k.status === 'On Track').length,
    allWatch: kpis.filter((k) => k.status === 'Watch').length,
    allAtRisk: kpis.filter((k) => k.status === 'At Risk').length,
    allPending: kpis.filter((k) => k.status === 'Pending').length,
    criticalCorporateKpis: corporate.filter((k) => k.status === 'At Risk'),
  };
}

export function computeDepartmentComposites(
  kpis: KpiRecord[],
  monthlyTasks: RoutineTaskRecord[]
): {
  rows: DepartmentCompositeRow[];
  overallCompositePct: number;
  overallTaskRatePct: number;
  tasksApprovedTotal: number;
  tasksTotal: number;
  topFunction: DepartmentCompositeRow;
} {
  const deptMeta: Array<{ key: DepartmentKey; shortName: string; owner: string }> = [
    { key: 'LOGISTICS & INVENTORY', shortName: 'LOGISTICS', owner: 'Assefa Hagose' },
    { key: 'PROCUREMENT', shortName: 'PROCUREMENT', owner: 'Bemnet Abebe' },
    { key: 'REGULATORY AFFAIRS', shortName: 'REGULATORY', owner: 'Mintesinote Nida' },
    { key: 'MIS / IT', shortName: 'MIS / IT', owner: 'Ahmed Seid' },
  ];

  const rows: DepartmentCompositeRow[] = deptMeta.map(({ key, shortName, owner }) => {
    const corpKpis = kpis.filter((k) => k.department === key && k.type === 'CORPORATE');
    const kpiAvg =
      corpKpis.length > 0
        ? round1(corpKpis.reduce((sum, k) => sum + (k.achievementPct ?? 0), 0) / corpKpis.length)
        : 0;
    const deptTasks = monthlyTasks.filter((t) => t.department === key && t.cadence === 'Monthly');
    const approvedTasks = deptTasks.filter((t) => t.verified).length;
    const taskRate = deptTasks.length > 0 ? round1((approvedTasks / deptTasks.length) * 100) : 0;

    // Matching PDF Page 10 composite methodology:
    // If department has monthly routine tasks, Composite = 0.6 * KPI Avg + 0.4 * Task Rate.
    // If 0 tasks scheduled (Regulatory Affairs 0/0), Composite = KPI Avg (71.0%).
    const compositeScore =
      deptTasks.length > 0 ? round1(kpiAvg * 0.6 + taskRate * 0.4) : kpiAvg;

    return {
      department: key,
      shortName,
      owner,
      kpiVerifiedCount: corpKpis.filter((k) => k.approval === 'Verified & Approved').length,
      kpiTotalCount: corpKpis.length,
      kpiAvgPct: kpiAvg,
      onTrackCount: corpKpis.filter((k) => k.status === 'On Track').length,
      watchCount: corpKpis.filter((k) => k.status === 'Watch').length,
      atRiskCount: corpKpis.filter((k) => k.status === 'At Risk').length,
      tasksApproved: approvedTasks,
      tasksTotal: deptTasks.length,
      taskRatePct: taskRate,
      compositeScorePct: compositeScore,
    };
  });

  const allCorp = kpis.filter((k) => k.type === 'CORPORATE');
  const corpMean =
    allCorp.length > 0
      ? round1(allCorp.reduce((sum, k) => sum + (k.achievementPct ?? 0), 0) / allCorp.length)
      : 0;

  const monthlyOnly = monthlyTasks.filter((t) => t.cadence === 'Monthly');
  const tasksApprovedTotal = monthlyOnly.filter((t) => t.verified).length;
  const tasksTotal = monthlyOnly.length;
  const overallTaskRatePct = tasksTotal > 0 ? round1((tasksApprovedTotal / tasksTotal) * 100) : 0;
  const overallCompositePct = round1(corpMean * 0.6 + overallTaskRatePct * 0.4);

  const sortedByScore = [...rows].sort((a, b) => b.compositeScorePct - a.compositeScorePct);
  const topRow =
    sortedByScore[0] && sortedByScore[0].compositeScorePct > 0
      ? sortedByScore[0]
      : {
          ...sortedByScore[0],
          shortName: 'Awaiting Data',
          owner: 'Awaiting Verified KPIs',
        };

  return {
    rows,
    overallCompositePct,
    overallTaskRatePct,
    tasksApprovedTotal,
    tasksTotal,
    topFunction: topRow,
  };
}

export function calculateOrderRefillPlan(sku: StockSku, targetMaxMos = POLICY_MAX_MOS): {
  gapToMinMos: number;
  gapToMaxMos: number;
  recommendedOrderUnits: number;
  postPipelineStatus: 'Under Min (<5 mo)' | 'Within Policy (5–12 mo)' | 'Above Max (>12 mo)';
} {
  const gapToMinMos = round2(Math.max(0, POLICY_MIN_MOS - sku.totalMos));
  const gapToMaxMos = round2(Math.max(0, targetMaxMos - sku.totalMos));
  const recommendedOrderUnits = Math.round(gapToMaxMos * sku.amcUnits);
  const postPipelineStatus =
    sku.totalMos < POLICY_MIN_MOS
      ? 'Under Min (<5 mo)'
      : sku.totalMos > POLICY_MAX_MOS
      ? 'Above Max (>12 mo)'
      : 'Within Policy (5–12 mo)';

  return {
    gapToMinMos,
    gapToMaxMos,
    recommendedOrderUnits,
    postPipelineStatus,
  };
}

export interface SkuStockoutStats {
  stockedOutBranches: number;
  criticalBranches: number;
  watchBranches: number;
  healthyBranches: number;
  totalBranches: number;
  stockoutRatePct: number;
  stockedOutBranchNames: string[];
}

export function getSkuStockoutStats(sku: StockSku): SkuStockoutStats {
  const totalBranches = sku.regions.length;
  const stockedOut = sku.regions.filter((r) => r.sohUnits === 0);
  const criticalBranches = sku.regions.filter((r) => r.sohUnits > 0 && r.mos < CRITICAL_MOS_THRESHOLD).length;
  const watchBranches = sku.regions.filter((r) => r.mos >= CRITICAL_MOS_THRESHOLD && r.mos < POLICY_MIN_MOS).length;
  const healthyBranches = sku.regions.filter((r) => r.mos >= POLICY_MIN_MOS).length;

  return {
    stockedOutBranches: stockedOut.length,
    criticalBranches,
    watchBranches,
    healthyBranches,
    totalBranches,
    stockoutRatePct: totalBranches > 0 ? round1((stockedOut.length / totalBranches) * 100) : 0,
    stockedOutBranchNames: stockedOut.map((r) => r.branch),
  };
}

export interface PortfolioStockoutMetrics {
  totalBranchSlots: number;
  stockedOutSlots: number;
  regionalStockoutRatePct: number;
  skusWithStockoutCount: number;
  skuStockoutRatePct: number;
}

export function computeStockoutMetrics(skus: StockSku[]): PortfolioStockoutMetrics {
  const totalBranchSlots = skus.reduce((acc, s) => acc + s.regions.length, 0);
  const stockedOutSlots = skus.reduce(
    (acc, s) => acc + s.regions.filter((r) => r.sohUnits === 0).length,
    0
  );
  const skusWithStockoutCount = skus.filter((s) =>
    s.regions.some((r) => r.sohUnits === 0)
  ).length;

  return {
    totalBranchSlots,
    stockedOutSlots,
    regionalStockoutRatePct:
      totalBranchSlots > 0 ? round1((stockedOutSlots / totalBranchSlots) * 100) : 0,
    skusWithStockoutCount,
    skuStockoutRatePct:
      skus.length > 0 ? round1((skusWithStockoutCount / skus.length) * 100) : 0,
  };
}

/**
 * Advances or updates a shipment's stage; if transitioned to Stage 5 ("Received"),
 * shifts pipeline stock into National SOH and DKT Central Warehouse so MOS & risk counts update live.
 */
export function applyShipmentStageTransition(
  orders: ProcurementOrder[],
  skus: StockSku[],
  orderCode: string,
  newStageIndex: ShipmentStageIndex
): { orders: ProcurementOrder[]; skus: StockSku[] } {
  const targetOrder = orders.find((o) => o.orderCode === orderCode);
  if (!targetOrder) return { orders, skus };

  const wasReceived = targetOrder.stageIndex === 5;
  const willBeReceived = newStageIndex === 5;

  const updatedOrders = orders.map((o) => {
    if (o.orderCode !== orderCode) return o;
    const stageName = SHIPMENT_STAGES[newStageIndex];
    return {
      ...o,
      stageIndex: newStageIndex,
      currentStatus:
        newStageIndex === 5
          ? 'Received at DKT Central Warehouse (GRN Posted)'
          : newStageIndex === 4
          ? 'Arriving to DKT Central Warehouse'
          : newStageIndex === 3
          ? 'Goods Arrived at Port'
          : newStageIndex === 2
          ? 'In Transit / Pre-Port Clearance'
          : newStageIndex === 1
          ? 'PO Issued · Pre-Shipment'
          : `Stage: ${stageName}`,
      riskTag: newStageIndex === 5 ? ('LOW RISK' as const) : o.riskTag,
    };
  });

  if (wasReceived === willBeReceived) {
    return { orders: updatedOrders, skus };
  }

  const updatedSkus = skus.map((sku) => {
    if (sku.id !== targetOrder.skuId) return sku;
    const deltaUnits = willBeReceived ? targetOrder.quantityUnits : -targetOrder.quantityUnits;
    const nextNationalSoh = Math.max(0, sku.nationalSohUnits + deltaUnits);
    const nextPipelineUnits = Math.max(0, sku.pipelineUnits - deltaUnits);
    const nextNationalMos = sku.amcUnits > 0 ? round2(nextNationalSoh / sku.amcUnits) : sku.nationalMos;
    const nextPipelineMos = sku.amcUnits > 0 ? round2(nextPipelineUnits / sku.amcUnits) : 0;
    const nextTotalMos = round2(nextNationalMos + nextPipelineMos);

    const nextRisk: StockSku['riskLevel'] =
      nextNationalMos < CRITICAL_MOS_THRESHOLD
        ? 'High Risk'
        : nextNationalMos < POLICY_MIN_MOS
        ? 'Watch'
        : nextNationalMos > POLICY_MAX_MOS
        ? 'Overstock'
        : 'Low Risk';

    const nextRegions = sku.regions.map((reg) => {
      const b = reg.branch.toLowerCase();
      if (!b.includes('central') && !b.includes('jacros') && b !== 'cwh') return reg;
      const cwhSoh = Math.max(0, reg.sohUnits + deltaUnits);
      const cwhMos = reg.monthlyDemand > 0 ? round2(cwhSoh / reg.monthlyDemand) : nextNationalMos;
      return {
        ...reg,
        sohUnits: cwhSoh,
        mos: cwhMos,
        status:
          cwhSoh === 0
            ? ('Stockout' as const)
            : cwhMos < 2
            ? ('Critical' as const)
            : cwhMos < 5
            ? ('Watch' as const)
            : ('Healthy' as const),
      };
    });

    return {
      ...sku,
      nationalSohUnits: nextNationalSoh,
      pipelineUnits: nextPipelineUnits,
      nationalMos: nextNationalMos,
      pipelineMos: nextPipelineMos,
      totalMos: nextTotalMos,
      riskLevel: nextRisk,
      regions: nextRegions,
    };
  });

  return { orders: updatedOrders, skus: updatedSkus };
}

export interface FormulaEvaluationResult {
  computedActual: number;
  formattedActual: string;
  achievementPct: number;
  status: KpiStatus;
  liveSubstitution: string;
  gaugePositionPct: number; // 0 to 100 along visual SLA gauge
}

export function evaluateKpiFormula(
  spec: KpiFormulaSpec,
  values: Record<string, number>
): FormulaEvaluationResult {
  const [inA, inB] = spec.inputs;
  const a = values[inA.key] ?? inA.defaultValue;
  const b = inB ? values[inB.key] ?? inB.defaultValue : 1;
  const safeB = b <= 0 ? 1 : b;

  let actual = 0;
  let substitution = '';

  if (spec.code === 'K1' && spec.unitSuffix === 'Days') {
    if (values.num !== undefined && values.ecDos === undefined) {
      actual = Math.max(0, Math.round(values.num));
      substitution = `${actual} Days (DOS > 0d)`;
    } else {
      const ec = Math.max(0, Math.round(values.ecDos ?? spec.inputs[0]?.defaultValue ?? 0));
      const condom = Math.max(0, Math.round(values.condomDos ?? spec.inputs[1]?.defaultValue ?? 0));
      const skit = Math.max(0, Math.round(values.skitDos ?? spec.inputs[2]?.defaultValue ?? 0));
      actual = ec + condom + skit;
      substitution = `${ec}d (EC) + ${condom}d (Condom) + ${skit}d (S-Kit) = ${actual} Days`;
    }
  } else if (spec.multiplierText === '× 100') {
    actual = round2((a / safeB) * 100);
    substitution = `(${a.toLocaleString()} ÷ ${safeB.toLocaleString()}) × 100 = ${actual}%`;
  } else {
    actual = round1(a / safeB);
    substitution = `${a.toLocaleString()} ÷ ${safeB.toLocaleString()} = ${actual} ${spec.unitSuffix}`;
  }

  const formattedActual =
    spec.unitSuffix === '%' ? `${actual}%` : `${actual} ${spec.unitSuffix}`;

  const { achievementPct, status } = computeKpiAchievementAndStatus(
    spec.code,
    formattedActual,
    spec.slaLabel
  );

  const ach = achievementPct ?? 0;

  // Position marker on SLA threshold gauge (0 = best, 100 = worst for lower_better; 0..100 for higher_better)
  let gaugePositionPct = ach;
  if (spec.direction === 'lower_better') {
    const worstScale =
      spec.code === 'K1' && spec.unitSuffix === 'Days'
        ? spec.targetValue === 0
          ? 155
          : spec.targetValue * 2.2
        : spec.targetValue === 0
        ? 10
        : spec.targetValue * 2.2;
    gaugePositionPct = Math.min(100, Math.max(0, round1((actual / worstScale) * 100)));
  } else {
    gaugePositionPct = Math.min(100, Math.max(0, round1(actual)));
  }

  return {
    computedActual: actual,
    formattedActual,
    achievementPct: ach,
    status,
    liveSubstitution: `${substitution} → ${ach}% Ach (${status})`,
    gaugePositionPct,
  };
}

export interface KpiBreakdownDetails {
  historicalPoints: KpiHistoricalPoint[];
  quarterlyForecasts: KpiQuarterlyForecast[];
  hasRealData: boolean;
  ytdSummaryLabel: string;
}

const FORECAST_QUARTERS: Array<KpiQuarterlyForecast['quarter']> = [
  'Q1 2027',
  'Q2 2027',
  'Q3 2027',
  'Q4 2027',
];

function formatProjectedKpiValue(code: string, targetRaw: string, val: number): string {
  if (code === 'K1' || code === 'K4' || code === 'K8' || code === 'K13' || targetRaw.toLowerCase().includes('day')) {
    return `${Math.round(val)} Days`;
  }
  if (code === 'K19' || targetRaw.toLowerCase().includes('hour')) {
    return `${round1(val)} hrs`;
  }
  if (code === 'K14' && !targetRaw.includes('%')) {
    return `${Math.round(val)} times`;
  }
  if (code === 'K5' || code === 'K18') {
    return `${round2(val)}%`;
  }
  return `${round1(val)}%`;
}

function getForecastDriverNote(kpi: KpiRecord, quarterIndex: number): string {
  if (kpi.department === 'LOGISTICS & INVENTORY') {
    return [
      'Regional branch allocation & FEFO dispatch stabilization',
      'Demand forecast smoothing across A-class SKUs',
      'Full 9-hub policy band balance incl. Dessie (5–12 MOS)',
      'Sustained ≥95% OTD & zero A-item stockouts',
    ][quarterIndex];
  }
  if (kpi.department === 'PROCUREMENT') {
    return [
      'Djibouti port customs pre-clearance & LC release',
      'Supplier lead-time SLA enforcement (≤90 days)',
      'Consolidated inbound freight & demurrage reduction',
      'Full quarterly supplier scorecard compliance',
    ][quarterIndex];
  }
  if (kpi.department === 'REGULATORY AFFAIRS') {
    return [
      'Priority EFDA submission & dossier backlog clearance',
      'Q2 dossier renewals & CAPA closure execution',
      'GDP & SOP audit remediation across hubs',
      'Sustained 100% registration & ≤30-day marketing SLA',
    ][quarterIndex];
  }
  return [
    'SAP B1 Phase 4 stability & daily batch monitoring',
    'Automated regional POS-SAP sync hardening',
    'Transaction accuracy & user access compliance audit',
    'Target ≥99% ERP uptime & full SLA sustainment',
  ][quarterIndex];
}

/**
 * Resolves historical 2026 data points and projects Q1–Q4 2027 quarterly forecasts
 * strictly from verified entered KPI data (never fabricates fake numbers when Pending).
 */
export function buildKpiBreakdownDetails(kpi: KpiRecord): KpiBreakdownDetails {
  const existingHistorical = (kpi.historicalPoints ?? []).filter(
    (p) => p.period.trim().length > 0
  );

  const hasEnteredActual =
    kpi.status !== 'Pending' &&
    kpi.actualRaw.trim() !== '' &&
    !/^(pending|—|-|tbd)$/i.test(kpi.actualRaw.trim());

  const historicalPoints: KpiHistoricalPoint[] =
    existingHistorical.length > 0
      ? existingHistorical
      : hasEnteredActual
      ? [
          {
            period: 'YTD 2026',
            actualRaw: kpi.actualRaw,
            achievementPct: kpi.achievementPct,
            targetRaw: kpi.target,
            sourceRef: kpi.verifiedSourceRef || kpi.dataSource,
          },
        ]
      : [];

  if (kpi.quarterlyForecasts && kpi.quarterlyForecasts.length === 4) {
    return {
      historicalPoints,
      quarterlyForecasts: kpi.quarterlyForecasts,
      hasRealData: hasEnteredActual || existingHistorical.length > 0,
      ytdSummaryLabel: hasEnteredActual ? `${kpi.actualRaw} (${kpi.achievementPct ?? 0}% Ach)` : 'Awaiting YTD 2026 Entry',
    };
  }

  if (!hasEnteredActual || kpi.actualNumeric === null) {
    return {
      historicalPoints,
      quarterlyForecasts: FORECAST_QUARTERS.map((quarter) => ({
        quarter,
        projectedRaw: 'Awaiting YTD 2026',
        projectedAchievementPct: null,
        targetRaw: kpi.target,
        confidence: 'Awaiting Baseline',
        driverNote: 'Enter verified YTD 2026 actuals and data source to generate quarterly forecast.',
      })),
      hasRealData: existingHistorical.length > 0,
      ytdSummaryLabel: 'Awaiting YTD 2026 Entry',
    };
  }

  const startNum = kpi.actualNumeric;
  const targetNum = extractNumericValue(kpi.target) ?? (kpi.code === 'K1' ? 0 : 100);
  const isLowerBetter =
    kpi.code === 'K1' ||
    kpi.code === 'K4' ||
    kpi.code === 'K5' ||
    kpi.code === 'K8' ||
    kpi.code === 'K12' ||
    kpi.code === 'K13' ||
    kpi.code === 'K19' ||
    kpi.target.includes('≤') ||
    kpi.target.includes('<');

  const weights = [0.35, 0.65, 0.85, 1.0];
  const quarterlyForecasts: KpiQuarterlyForecast[] = FORECAST_QUARTERS.map((quarter, idx) => {
    const alreadyMet = isLowerBetter ? startNum <= targetNum : startNum >= targetNum;
    const projectedVal = alreadyMet
      ? startNum
      : startNum + (targetNum - startNum) * weights[idx];
    const projectedRaw = formatProjectedKpiValue(kpi.code, kpi.target, projectedVal);
    const evalRes = computeKpiAchievementAndStatus(kpi.code, projectedRaw, kpi.target);
    const ach = evalRes.achievementPct ?? 0;

    return {
      quarter,
      projectedRaw,
      projectedAchievementPct: ach,
      targetRaw: kpi.target,
      confidence:
        ach >= 95 ? 'High' : ach >= 85 ? 'Medium' : 'Needs Intervention',
      driverNote: getForecastDriverNote(kpi, idx),
    };
  });

  return {
    historicalPoints,
    quarterlyForecasts,
    hasRealData: true,
    ytdSummaryLabel: `${kpi.actualRaw} (${kpi.achievementPct ?? 0}% Ach)`,
  };
}

/**
 * Derives departmental & corporate achievement trajectory purely from entered historical
 * KPI data points (returns [] when no real historical data has been entered).
 */
export function deriveTrajectoryFromKpis(kpis: KpiRecord[]): MonthlyTrajectoryPoint[] {
  const periodOrder: string[] = [];
  const periodSeen = new Set<string>();

  for (const kpi of kpis) {
    for (const pt of kpi.historicalPoints ?? []) {
      const label = pt.period.trim();
      if (label && pt.achievementPct !== null && !periodSeen.has(label)) {
        periodSeen.add(label);
        periodOrder.push(label);
      }
    }
  }

  if (periodOrder.length === 0) {
    const scoredCorp = kpis.filter((k) => k.type === 'CORPORATE' && k.achievementPct !== null);
    if (scoredCorp.length === 0) return [];
    const avgDept = (dept: DepartmentKey) => {
      const rows = kpis.filter((k) => k.department === dept && k.achievementPct !== null);
      return rows.length > 0
        ? round1(rows.reduce((s, r) => s + (r.achievementPct ?? 0), 0) / rows.length)
        : 0;
    };
    return [
      {
        month: 'YTD 2026',
        corporateMean: round1(
          scoredCorp.reduce((s, r) => s + (r.achievementPct ?? 0), 0) / scoredCorp.length
        ),
        logistics: avgDept('LOGISTICS & INVENTORY'),
        procurement: avgDept('PROCUREMENT'),
        regulatory: avgDept('REGULATORY AFFAIRS'),
        misIt: avgDept('MIS / IT'),
        target: 100,
      },
    ];
  }

  return periodOrder.map((period) => {
    const valsFor = (filterFn: (k: KpiRecord) => boolean): number => {
      const vals: number[] = [];
      for (const k of kpis) {
        if (!filterFn(k)) continue;
        const hit = (k.historicalPoints ?? []).find((p) => p.period.trim() === period);
        if (hit && hit.achievementPct !== null) vals.push(hit.achievementPct);
      }
      return vals.length > 0 ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : 0;
    };

    return {
      month: period,
      corporateMean: valsFor((k) => k.type === 'CORPORATE'),
      logistics: valsFor((k) => k.department === 'LOGISTICS & INVENTORY'),
      procurement: valsFor((k) => k.department === 'PROCUREMENT'),
      regulatory: valsFor((k) => k.department === 'REGULATORY AFFAIRS'),
      misIt: valsFor((k) => k.department === 'MIS / IT'),
      target: 100,
    };
  });
}

export interface MonthlySpendRow extends MonthlySpendPoint {
  totalSpendUsd: number;
  varianceUsd: number;
  procurementSharePct: number;
}

export interface MonthlySpendSummary {
  rows: MonthlySpendRow[];
  totalProcurementUsd: number;
  totalOperationalUsd: number;
  totalCombinedUsd: number;
  totalBudgetCapUsd: number;
  budgetUtilizationPct: number;
  activePipelineCommittedUsd: number;
}

export function summarizeMonthlySpend(
  points: MonthlySpendPoint[],
  orders: ProcurementOrder[]
): MonthlySpendSummary {
  const rows: MonthlySpendRow[] = points.map((p) => {
    const procurementSpendUsd = Math.max(0, Math.round(p.procurementSpendUsd));
    const operationalSpendUsd = Math.max(0, Math.round(p.operationalSpendUsd));
    const budgetCapUsd = Math.max(0, Math.round(p.budgetCapUsd));
    const totalSpendUsd = procurementSpendUsd + operationalSpendUsd;
    const varianceUsd = budgetCapUsd - totalSpendUsd;
    const procurementSharePct =
      totalSpendUsd > 0 ? round1((procurementSpendUsd / totalSpendUsd) * 100) : 0;

    return {
      month: p.month.trim(),
      procurementSpendUsd,
      operationalSpendUsd,
      budgetCapUsd,
      sourceRef: p.sourceRef?.trim() || undefined,
      totalSpendUsd,
      varianceUsd,
      procurementSharePct,
    };
  });

  const totalProcurementUsd = rows.reduce((s, r) => s + r.procurementSpendUsd, 0);
  const totalOperationalUsd = rows.reduce((s, r) => s + r.operationalSpendUsd, 0);
  const totalCombinedUsd = totalProcurementUsd + totalOperationalUsd;
  const totalBudgetCapUsd = rows.reduce((s, r) => s + r.budgetCapUsd, 0);
  const budgetUtilizationPct =
    totalBudgetCapUsd > 0 ? round1((totalCombinedUsd / totalBudgetCapUsd) * 100) : 0;
  const activePipelineCommittedUsd = orders
    .filter((o) => o.stageIndex < 5)
    .reduce((sum, o) => sum + Math.max(0, o.estimatedValueUsd ?? 0), 0);

  return {
    rows,
    totalProcurementUsd,
    totalOperationalUsd,
    totalCombinedUsd,
    totalBudgetCapUsd,
    budgetUtilizationPct,
    activePipelineCommittedUsd,
  };
}

function escapeSpendCsvCell(val: string | number | undefined): string {
  if (val === undefined || val === null) return '';
  if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '0';
  let text = String(val);
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function exportMonthlySpendCsv(points: MonthlySpendPoint[]): string {
  const headers = [
    'Month',
    'Procurement Spend (USD)',
    'Operational Spend (USD)',
    'Total Spend (USD)',
    'Budget Cap (USD)',
    'Verified Source Ref',
  ];
  const rows = points.map((p) => {
    const proc = Math.max(0, Math.round(p.procurementSpendUsd));
    const ops = Math.max(0, Math.round(p.operationalSpendUsd));
    const cap = Math.max(0, Math.round(p.budgetCapUsd));
    return [p.month, proc, ops, proc + ops, cap, p.sourceRef ?? '']
      .map(escapeSpendCsvCell)
      .join(',');
  });
  return [headers.join(','), ...rows].join('\n');
}

export function parseMonthlySpendCsv(
  csvText: string,
  existing: MonthlySpendPoint[]
): { nextPoints: MonthlySpendPoint[]; errors: string[]; updatedCount: number; addedCount: number } {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      nextPoints: existing,
      errors: ['CSV must include a header row and at least one monthly spend row.'],
      updatedCount: 0,
      addedCount: 0,
    };
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idxMonth = headers.findIndex((h) => h.includes('month') || h.includes('period'));
  const idxProc = headers.findIndex((h) => h.includes('procurement'));
  const idxOps = headers.findIndex((h) => h.includes('operational') || h.includes('logistics'));
  const idxBudget = headers.findIndex((h) => h.includes('budget') || h.includes('cap'));
  const idxSource = headers.findIndex((h) => h.includes('source') || h.includes('ref'));

  if (idxMonth === -1 || (idxProc === -1 && idxOps === -1)) {
    return {
      nextPoints: existing,
      errors: ['CSV headers must include "Month" and at least "Procurement Spend (USD)" or "Operational Spend (USD)".'],
      updatedCount: 0,
      addedCount: 0,
    };
  }

  const next = [...existing];
  let updatedCount = 0;
  let addedCount = 0;

  const parseUsd = (raw: string | undefined): number => {
    if (!raw) return 0;
    const n = Number(raw.replace(/[$,\s]/g, ''));
    return Number.isFinite(n) && n >= 0 ? Math.round(n) : 0;
  };

  for (let i = 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    const month = (cols[idxMonth] ?? '').trim();
    if (!month) continue;

    const procurementSpendUsd = idxProc >= 0 ? parseUsd(cols[idxProc]) : 0;
    const operationalSpendUsd = idxOps >= 0 ? parseUsd(cols[idxOps]) : 0;
    const budgetCapUsd =
      idxBudget >= 0 ? parseUsd(cols[idxBudget]) : procurementSpendUsd + operationalSpendUsd;
    const sourceRef = idxSource >= 0 ? (cols[idxSource] ?? '').trim() : '';

    const matchIdx = next.findIndex((p) => p.month.toLowerCase() === month.toLowerCase());
    const entry: MonthlySpendPoint = {
      month,
      procurementSpendUsd,
      operationalSpendUsd,
      budgetCapUsd,
      sourceRef: sourceRef || undefined,
    };

    if (matchIdx >= 0) {
      next[matchIdx] = entry;
      updatedCount += 1;
    } else {
      next.push(entry);
      addedCount += 1;
    }
  }

  return { nextPoints: next, errors: [], updatedCount, addedCount };
}


