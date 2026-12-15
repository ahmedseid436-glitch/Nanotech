import type {
  DepartmentKey,
  KpiRecord,
  KpiStatus,
  KpiType,
  ProcurementOrder,
  SortCriterion,
  StockSku,
} from '../types/dashboard';
import { getSkuStockoutStats } from './analytics';

export function toggleMultiSortCriterion<K extends string>(
  current: SortCriterion<K>[],
  key: K,
  additive: boolean
): SortCriterion<K>[] {
  const existingIdx = current.findIndex((c) => c.key === key);

  if (!additive) {
    if (existingIdx === 0 && current.length === 1) {
      return [
        {
          key,
          direction: current[0].direction === 'asc' ? 'desc' : 'asc',
        },
      ];
    }
    if (existingIdx === 0 && current.length > 1) {
      return [
        {
          key,
          direction: current[0].direction === 'asc' ? 'desc' : 'asc',
        },
        ...current.slice(1),
      ];
    }
    return [{ key, direction: 'asc' }];
  }

  // Additive multi-column sort (Shift+Click or Multi-Sort Mode)
  if (existingIdx >= 0) {
    const target = current[existingIdx];
    if (target.direction === 'asc') {
      return current.map((item, idx) =>
        idx === existingIdx ? { ...item, direction: 'desc' } : item
      );
    }
    // Second flip removes this criterion from multi-sort stack
    return current.filter((_, idx) => idx !== existingIdx);
  }

  return [...current, { key, direction: 'asc' }];
}

function compareNullableNumbers(
  a: number | null | undefined,
  b: number | null | undefined,
  direction: 'asc' | 'desc'
): number {
  const aValid = typeof a === 'number' && Number.isFinite(a);
  const bValid = typeof b === 'number' && Number.isFinite(b);
  if (!aValid && !bValid) return 0;
  if (!aValid) return 1;
  if (!bValid) return -1;
  return direction === 'asc' ? (a as number) - (b as number) : (b as number) - (a as number);
}

function compareStrings(a: string, b: string, direction: 'asc' | 'desc'): number {
  const cmp = a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
  return direction === 'asc' ? cmp : -cmp;
}

// ============================================================================
// 1. KPI Ledger Multi-Column Sorting & Advanced Filtering
// ============================================================================

export type KpiSortKey =
  | 'code'
  | 'name'
  | 'department'
  | 'type'
  | 'frequency'
  | 'target'
  | 'actualNumeric'
  | 'achievementPct'
  | 'trendDeltaPct'
  | 'status'
  | 'approval'
  | 'owner';

export type AchievementBandFilter = 'ALL' | 'HIGH' | 'WATCH' | 'CRITICAL' | 'PENDING';
export type SourceVerificationFilter = 'ALL' | 'WITH_SOURCE' | 'STANDARD';

export interface KpiFilterState {
  search: string;
  department: 'ALL' | DepartmentKey;
  type: 'ALL' | KpiType;
  status: 'ALL' | KpiStatus;
  owner: string; // 'ALL' or owner substring
  frequency: 'ALL' | 'Monthly' | 'Quarterly';
  approval: 'ALL' | 'Verified & Approved' | 'Pending Verification';
  achievementBand: AchievementBandFilter;
  sourceFilter: SourceVerificationFilter;
}

export const DEFAULT_KPI_FILTERS: KpiFilterState = {
  search: '',
  department: 'ALL',
  type: 'ALL',
  status: 'ALL',
  owner: 'ALL',
  frequency: 'ALL',
  approval: 'ALL',
  achievementBand: 'ALL',
  sourceFilter: 'ALL',
};

const KPI_STATUS_RANK: Record<KpiStatus, number> = {
  'At Risk': 0,
  Watch: 1,
  Pending: 2,
  'On Track': 3,
};

function parseKpiCodeNum(code: string): number {
  const m = code.match(/\d+/);
  return m ? parseInt(m[0], 10) : 999;
}

export function filterKpiRecords(kpis: KpiRecord[], filters: KpiFilterState): KpiRecord[] {
  const q = filters.search.trim().toLowerCase();

  return kpis.filter((k) => {
    if (filters.department !== 'ALL' && k.department !== filters.department) return false;
    if (filters.type !== 'ALL' && k.type !== filters.type) return false;
    if (filters.status !== 'ALL' && k.status !== filters.status) return false;
    if (filters.frequency !== 'ALL' && k.frequency !== filters.frequency) return false;
    if (filters.approval !== 'ALL' && k.approval !== filters.approval) return false;
    if (filters.owner !== 'ALL' && !k.owner.toLowerCase().includes(filters.owner.toLowerCase())) {
      return false;
    }

    if (filters.achievementBand !== 'ALL') {
      const ach = k.achievementPct;
      if (filters.achievementBand === 'PENDING' && ach !== null) return false;
      if (filters.achievementBand === 'HIGH' && (ach === null || ach < 90)) return false;
      if (filters.achievementBand === 'WATCH' && (ach === null || ach < 70 || ach >= 90)) {
        return false;
      }
      if (filters.achievementBand === 'CRITICAL' && (ach === null || ach >= 70)) return false;
    }

    if (filters.sourceFilter === 'WITH_SOURCE') {
      if (!k.verifiedSourceRef || !k.verifiedSourceRef.trim()) return false;
    } else if (filters.sourceFilter === 'STANDARD') {
      if (k.verifiedSourceRef && k.verifiedSourceRef.trim()) return false;
    }

    if (q) {
      const haystack = `${k.code} ${k.name} ${k.owner} ${k.department} ${k.type} ${k.frequency} ${k.status} ${k.actualRaw} ${k.target} ${k.dataSource} ${k.verifiedSourceRef ?? ''} ${k.remark}`
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function sortKpiRecords(
  kpis: KpiRecord[],
  criteria: SortCriterion<KpiSortKey>[]
): KpiRecord[] {
  if (criteria.length === 0) return [...kpis];

  return [...kpis].sort((a, b) => {
    for (const { key, direction } of criteria) {
      let cmp = 0;
      switch (key) {
        case 'code': {
          const diff = parseKpiCodeNum(a.code) - parseKpiCodeNum(b.code);
          cmp = direction === 'asc' ? diff : -diff;
          break;
        }
        case 'name':
          cmp = compareStrings(a.name, b.name, direction);
          break;
        case 'department':
          cmp = compareStrings(a.department, b.department, direction);
          break;
        case 'type':
          cmp = compareStrings(a.type, b.type, direction);
          break;
        case 'frequency':
          cmp = compareStrings(a.frequency, b.frequency, direction);
          break;
        case 'target':
          cmp = compareStrings(a.target, b.target, direction);
          break;
        case 'actualNumeric':
          cmp = compareNullableNumbers(a.actualNumeric, b.actualNumeric, direction);
          break;
        case 'achievementPct':
          cmp = compareNullableNumbers(a.achievementPct, b.achievementPct, direction);
          break;
        case 'trendDeltaPct':
          cmp = compareNullableNumbers(a.trendDeltaPct, b.trendDeltaPct, direction);
          break;
        case 'status': {
          const diff = KPI_STATUS_RANK[a.status] - KPI_STATUS_RANK[b.status];
          cmp = direction === 'asc' ? diff : -diff;
          break;
        }
        case 'approval':
          cmp = compareStrings(a.approval, b.approval, direction);
          break;
        case 'owner':
          cmp = compareStrings(a.owner, b.owner, direction);
          break;
      }
      if (cmp !== 0) return cmp;
    }
    return parseKpiCodeNum(a.code) - parseKpiCodeNum(b.code);
  });
}

// ============================================================================
// 2. Weekly Stock Status Table Sorting & Filtering
// ============================================================================

export type StockSortKey =
  | 'name'
  | 'abcClass'
  | 'unitLabel'
  | 'nationalSohUnits'
  | 'amcUnits'
  | 'nationalMos'
  | 'totalMos'
  | 'stockoutRatePct'
  | 'expiryAlertsCount'
  | 'riskLevel';

export type MosBandFilter = 'ALL' | 'CRITICAL' | 'BELOW_MIN' | 'HEALTHY' | 'OVERSTOCK';

export interface StockFilterState {
  search: string;
  abcClass: 'ALL' | 'A' | 'B' | 'C';
  riskLevel: 'ALL' | StockSku['riskLevel'];
  mosBand: MosBandFilter;
  hubStockout: string; // 'ALL' | 'HAS_STOCKOUT' | 'ZERO_STOCKOUT' | 'HAS_EXPIRY' | 'BRANCH:<branchName>'
}

export const DEFAULT_STOCK_FILTERS: StockFilterState = {
  search: '',
  abcClass: 'ALL',
  riskLevel: 'ALL',
  mosBand: 'ALL',
  hubStockout: 'ALL',
};

const STOCK_RISK_RANK: Record<StockSku['riskLevel'], number> = {
  'High Risk': 0,
  Watch: 1,
  Overstock: 2,
  'Low Risk': 3,
};

export function filterStockSkus(skus: StockSku[], filters: StockFilterState): StockSku[] {
  const q = filters.search.trim().toLowerCase();

  return skus.filter((sku) => {
    if (filters.abcClass !== 'ALL' && sku.abcClass !== filters.abcClass) return false;
    if (filters.riskLevel !== 'ALL' && sku.riskLevel !== filters.riskLevel) return false;

    if (filters.mosBand !== 'ALL') {
      if (filters.mosBand === 'CRITICAL' && sku.nationalMos >= 2.0) return false;
      if (
        filters.mosBand === 'BELOW_MIN' &&
        (sku.nationalMos < 2.0 || sku.nationalMos >= 5.0)
      ) {
        return false;
      }
      if (
        filters.mosBand === 'HEALTHY' &&
        (sku.nationalMos < 5.0 || sku.nationalMos > 12.0)
      ) {
        return false;
      }
      if (filters.mosBand === 'OVERSTOCK' && sku.nationalMos <= 12.0) return false;
    }

    const stats = getSkuStockoutStats(sku);
    if (filters.hubStockout === 'HAS_STOCKOUT' && stats.stockedOutBranches === 0) return false;
    if (filters.hubStockout === 'ZERO_STOCKOUT' && stats.stockedOutBranches > 0) return false;
    if (filters.hubStockout === 'HAS_EXPIRY' && sku.expiryAlertsCount <= 0) return false;
    if (filters.hubStockout.startsWith('BRANCH:')) {
      const targetBranch = filters.hubStockout.slice(7).toLowerCase();
      const matchedZero = sku.regions.some(
        (r) => r.branch.toLowerCase() === targetBranch && r.sohUnits === 0
      );
      if (!matchedZero) return false;
    }

    if (q) {
      const branchNames = sku.regions.map((r) => `${r.branch} ${r.status}`).join(' ');
      const haystack = `${sku.id} ${sku.name} ${sku.shortName} ${sku.unitLabel} ${sku.orderCode ?? ''} ${sku.flaggedBatch ?? ''} ${sku.actionNote} ${branchNames}`
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function sortStockSkus(
  skus: StockSku[],
  criteria: SortCriterion<StockSortKey>[]
): StockSku[] {
  if (criteria.length === 0) return [...skus];

  return [...skus].sort((a, b) => {
    const aStats = getSkuStockoutStats(a);
    const bStats = getSkuStockoutStats(b);

    for (const { key, direction } of criteria) {
      let cmp = 0;
      switch (key) {
        case 'name':
          cmp = compareStrings(a.name, b.name, direction);
          break;
        case 'abcClass':
          cmp = compareStrings(a.abcClass, b.abcClass, direction);
          break;
        case 'unitLabel':
          cmp = compareStrings(a.unitLabel, b.unitLabel, direction);
          break;
        case 'nationalSohUnits':
          cmp = compareNullableNumbers(a.nationalSohUnits, b.nationalSohUnits, direction);
          break;
        case 'amcUnits':
          cmp = compareNullableNumbers(a.amcUnits, b.amcUnits, direction);
          break;
        case 'nationalMos':
          cmp = compareNullableNumbers(a.nationalMos, b.nationalMos, direction);
          break;
        case 'totalMos':
          cmp = compareNullableNumbers(a.totalMos, b.totalMos, direction);
          break;
        case 'stockoutRatePct':
          cmp = compareNullableNumbers(
            aStats.stockoutRatePct,
            bStats.stockoutRatePct,
            direction
          );
          break;
        case 'expiryAlertsCount':
          cmp = compareNullableNumbers(a.expiryAlertsCount, b.expiryAlertsCount, direction);
          break;
        case 'riskLevel': {
          const diff = STOCK_RISK_RANK[a.riskLevel] - STOCK_RISK_RANK[b.riskLevel];
          cmp = direction === 'asc' ? diff : -diff;
          break;
        }
      }
      if (cmp !== 0) return cmp;
    }

    return compareStrings(a.name, b.name, 'asc');
  });
}

// ============================================================================
// 3. Pipeline Shipments Sorting & Filtering
// ============================================================================

export type OrderSortKey =
  | 'orderCode'
  | 'skuName'
  | 'quantityUnits'
  | 'riskTag'
  | 'origin'
  | 'stageIndex'
  | 'edd'
  | 'mosDelta'
  | 'estimatedValueUsd';

export type OrderPresetFilter = 'ALL' | 'PORT_JACROS' | 'HIGH_RISK' | 'PRE_SHIPMENT' | 'RECEIVED';

export interface OrderFilterState {
  search: string;
  preset: OrderPresetFilter;
  riskTag: 'ALL' | ProcurementOrder['riskTag'];
  stageIndex: 'ALL' | '0' | '1' | '2' | '3' | '4' | '5';
}

export const DEFAULT_ORDER_FILTERS: OrderFilterState = {
  search: '',
  preset: 'ALL',
  riskTag: 'ALL',
  stageIndex: 'ALL',
};

const ORDER_RISK_RANK: Record<ProcurementOrder['riskTag'], number> = {
  'HIGH RISK': 0,
  WATCH: 1,
  'LOW RISK': 2,
};

export function filterProcurementOrders(
  orders: ProcurementOrder[],
  filters: OrderFilterState
): ProcurementOrder[] {
  const q = filters.search.trim().toLowerCase();

  return orders.filter((o) => {
    if (filters.preset === 'PORT_JACROS' && o.stageIndex !== 3 && o.stageIndex !== 4) {
      return false;
    }
    if (
      filters.preset === 'HIGH_RISK' &&
      o.riskTag !== 'HIGH RISK' &&
      o.riskTag !== 'WATCH'
    ) {
      return false;
    }
    if (filters.preset === 'PRE_SHIPMENT' && o.stageIndex > 2) return false;
    if (filters.preset === 'RECEIVED' && o.stageIndex !== 5) return false;

    if (filters.riskTag !== 'ALL' && o.riskTag !== filters.riskTag) return false;
    if (filters.stageIndex !== 'ALL' && String(o.stageIndex) !== filters.stageIndex) {
      return false;
    }

    if (q) {
      const haystack = `${o.orderCode} ${o.skuName} ${o.quantityLabel} ${o.origin} ${o.currentStatus} ${o.destination} ${o.edd} ${o.actionGuidance}`
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function sortProcurementOrders(
  orders: ProcurementOrder[],
  criteria: SortCriterion<OrderSortKey>[]
): ProcurementOrder[] {
  if (criteria.length === 0) return [...orders];

  return [...orders].sort((a, b) => {
    for (const { key, direction } of criteria) {
      let cmp = 0;
      switch (key) {
        case 'orderCode':
          cmp = compareStrings(a.orderCode, b.orderCode, direction);
          break;
        case 'skuName':
          cmp = compareStrings(a.skuName, b.skuName, direction);
          break;
        case 'quantityUnits':
          cmp = compareNullableNumbers(a.quantityUnits, b.quantityUnits, direction);
          break;
        case 'riskTag': {
          const diff = ORDER_RISK_RANK[a.riskTag] - ORDER_RISK_RANK[b.riskTag];
          cmp = direction === 'asc' ? diff : -diff;
          break;
        }
        case 'origin':
          cmp = compareStrings(a.origin, b.origin, direction);
          break;
        case 'stageIndex':
          cmp = compareNullableNumbers(a.stageIndex, b.stageIndex, direction);
          break;
        case 'edd':
          cmp = compareStrings(a.edd, b.edd, direction);
          break;
        case 'mosDelta':
          cmp = compareNullableNumbers(a.mosDelta, b.mosDelta, direction);
          break;
        case 'estimatedValueUsd':
          cmp = compareNullableNumbers(
            a.estimatedValueUsd ?? null,
            b.estimatedValueUsd ?? null,
            direction
          );
          break;
      }
      if (cmp !== 0) return cmp;
    }

    return compareStrings(a.orderCode, b.orderCode, 'asc');
  });
}
