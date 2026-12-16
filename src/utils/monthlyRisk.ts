import type {
  MonthlyRiskAnalysisRow,
  MonthlyRiskClassification,
  MonthlyRiskOverride,
  SortCriterion,
  StockSku,
} from '../types/dashboard';
import { parseCsvLine, round2 } from './analytics';
import {
  escapeCsvCell,
  findBestSkuMatchIndex,
  parseWeeklyStockCsv,
  recomputeSkuMetrics,
  upsertPreviewRow,
  type ImportPreviewRow,
} from './inventoryDataIo';

export const MONTHLY_POLICY_DEFAULT_MIN_MOS = 6;
export const MONTHLY_POLICY_MAX_MOS = 12;

export interface MonthlyPolicyEvaluation {
  minMosMonths: number;
  maxMosMonths: number;
  minQtyUnits: number;
  maxQtyUnits: number;
  currentMos: number;
  riskClassification: MonthlyRiskClassification;
  policyAction: string;
  gapToMinUnits: number;
  excessOverMaxUnits: number;
}

/**
 * Evaluates National-level Min-Max & Risk Logic based on DKT Ethiopia Policy Card:
 * - Maximum Stock (Max): 12 Months of Stock (MOS)
 * - Safety Stock (Min): Default 6 Months (depends on Item Movement History)
 * - HIGH RISK (Stockout): Current Stock < Min Quantity (Current MOS < Min months)
 * - MEDIUM RISK (Wastage/Excess): Current Stock > Max Quantity (Current MOS > 12 months)
 * - LOW RISK (Optimal): Min Quantity <= Current Stock <= Max Quantity
 */
export function evaluateMonthlyPolicyRisk(params: {
  nationalSohUnits: number;
  amcUnits: number;
  minMosMonths?: number;
  maxMosMonths?: number;
}): MonthlyPolicyEvaluation {
  const cleanSoh = Math.max(0, Math.round(params.nationalSohUnits));
  const cleanAmc = Math.max(0, Math.round(params.amcUnits));
  const rawMin = params.minMosMonths ?? MONTHLY_POLICY_DEFAULT_MIN_MOS;
  const maxMosMonths = Math.max(1, Math.min(24, Math.round(params.maxMosMonths ?? MONTHLY_POLICY_MAX_MOS)));
  const minMosMonths = Math.max(1, Math.min(maxMosMonths - 1, Math.round(rawMin)));

  const minQtyUnits = Math.round(cleanAmc * minMosMonths);
  const maxQtyUnits = Math.round(cleanAmc * maxMosMonths);
  const currentMos = cleanAmc > 0 ? round2(cleanSoh / cleanAmc) : cleanSoh > 0 ? 99 : 0;

  let riskClassification: MonthlyRiskClassification = 'LOW RISK';
  let policyAction = 'No action required.';

  if (cleanSoh < minQtyUnits) {
    riskClassification = 'HIGH RISK';
    policyAction = 'Immediate Resupply required.';
  } else if (cleanSoh > maxQtyUnits) {
    riskClassification = 'MEDIUM RISK';
    policyAction = 'Stop ordering, redistribute, or monitor expiry.';
  }

  return {
    minMosMonths,
    maxMosMonths,
    minQtyUnits,
    maxQtyUnits,
    currentMos,
    riskClassification,
    policyAction,
    gapToMinUnits: cleanSoh < minQtyUnits ? minQtyUnits - cleanSoh : 0,
    excessOverMaxUnits: cleanSoh > maxQtyUnits ? cleanSoh - maxQtyUnits : 0,
  };
}

function defaultMitigationPlanForSku(
  sku: StockSku,
  evalResult: MonthlyPolicyEvaluation
): { action: string; owner: string; status: 'Open' | 'In Progress' | 'Mitigated' } {
  if (evalResult.riskClassification === 'HIGH RISK') {
    if (sku.pipelineUnits > 0) {
      return {
        action: `Expedite inbound pipeline (${sku.pipelineUnits.toLocaleString('en-US')} ${sku.unitLabel}${sku.orderCode ? ` · ${sku.orderCode}` : ''}) and allocate emergency buffer to stocked-out hubs.`,
        owner: 'Procurement & Inventory',
        status: 'In Progress',
      };
    }
    return {
      action: sku.actionNote?.trim()
        ? sku.actionNote
        : `Trigger immediate resupply order for ${evalResult.gapToMinUnits.toLocaleString('en-US')} ${sku.unitLabel} to restore ${evalResult.minMosMonths}m safety stock.`,
      owner: 'Procurement Team',
      status: 'Open',
    };
  }

  if (evalResult.riskClassification === 'MEDIUM RISK') {
    return {
      action:
        sku.expiryAlertsCount > 0
          ? `Freeze new POs, prioritize FEFO push across hubs (${sku.expiryAlertsCount} expiry alerts${sku.flaggedBatch ? ` · ${sku.flaggedBatch}` : ''}), and redistribute excess.`
          : 'Pause reorder cycle, rebalance regional hub stock, and monitor monthly burn rate.',
      owner: 'Inventory & Fulfillment',
      status: 'Open',
    };
  }

  return {
    action: 'Maintain routine monthly consumption tracking within 6–12m policy band.',
    owner: 'Inventory & Fulfillment',
    status: 'Mitigated',
  };
}

export function buildMonthlyRiskRows(
  skus: StockSku[],
  overrides: Record<string, MonthlyRiskOverride> = {}
): MonthlyRiskAnalysisRow[] {
  return skus.map((sku) => {
    const ov = overrides[sku.id];
    const evalResult = evaluateMonthlyPolicyRisk({
      nationalSohUnits: sku.nationalSohUnits,
      amcUnits: sku.amcUnits,
      minMosMonths: ov?.minMosMonths ?? MONTHLY_POLICY_DEFAULT_MIN_MOS,
      maxMosMonths: MONTHLY_POLICY_MAX_MOS,
    });

    const defaults = defaultMitigationPlanForSku(sku, evalResult);
    const recommendedOrderQty = Math.max(
      0,
      evalResult.maxQtyUnits - (sku.nationalSohUnits + sku.pipelineUnits)
    );

    return {
      skuId: sku.id,
      productName: sku.name,
      shortName: sku.shortName,
      abcClass: sku.abcClass,
      unitLabel: sku.unitLabel,
      nationalSohUnits: sku.nationalSohUnits,
      amcUnits: sku.amcUnits,
      minMosMonths: evalResult.minMosMonths,
      maxMosMonths: evalResult.maxMosMonths,
      minQtyUnits: evalResult.minQtyUnits,
      maxQtyUnits: evalResult.maxQtyUnits,
      currentMos: evalResult.currentMos,
      pipelineUnits: sku.pipelineUnits,
      totalMos: sku.totalMos,
      gapToMinUnits: evalResult.gapToMinUnits,
      excessOverMaxUnits: evalResult.excessOverMaxUnits,
      recommendedOrderQty,
      riskClassification: evalResult.riskClassification,
      policyAction: evalResult.policyAction,
      movementHistoryNote:
        ov?.movementHistoryNote?.trim() ||
        (evalResult.minMosMonths === MONTHLY_POLICY_DEFAULT_MIN_MOS
          ? `Standard ${MONTHLY_POLICY_DEFAULT_MIN_MOS}m Safety Stock (Item Mov History)`
          : `Adjusted ${evalResult.minMosMonths}m Safety Stock (Item Mov History)`),
      mitigationAction: ov?.mitigationAction?.trim() || defaults.action,
      mitigationOwner: ov?.mitigationOwner?.trim() || defaults.owner,
      targetCompletionDate: ov?.targetCompletionDate?.trim() || '',
      mitigationStatus: ov?.mitigationStatus || defaults.status,
      expiryAlertsCount: sku.expiryAlertsCount,
      flaggedBatch: sku.flaggedBatch,
      orderCode: sku.orderCode,
      updatedAt: ov?.updatedAt,
      updatedBy: ov?.updatedBy,
    };
  });
}

// ============================================================================
// Multi-Column Sorting & Filtering for Monthly Stock Status & Risk Sheet
// ============================================================================

export type MonthlyRiskSortKey =
  | 'productName'
  | 'abcClass'
  | 'nationalSohUnits'
  | 'amcUnits'
  | 'minMosMonths'
  | 'minQtyUnits'
  | 'maxQtyUnits'
  | 'currentMos'
  | 'totalMos'
  | 'riskClassification'
  | 'mitigationStatus';

export interface MonthlyRiskFilterState {
  search: string;
  riskClassification: 'ALL' | MonthlyRiskClassification;
  abcClass: 'ALL' | 'A' | 'B' | 'C';
  mitigationStatus: 'ALL' | 'Open' | 'In Progress' | 'Mitigated';
  pipelineCoverage: 'ALL' | 'NEEDS_ORDER' | 'PIPELINE_COVERED';
}

export const DEFAULT_MONTHLY_RISK_FILTERS: MonthlyRiskFilterState = {
  search: '',
  riskClassification: 'ALL',
  abcClass: 'ALL',
  mitigationStatus: 'ALL',
  pipelineCoverage: 'ALL',
};

const MONTHLY_RISK_RANK: Record<MonthlyRiskClassification, number> = {
  'HIGH RISK': 0,
  'MEDIUM RISK': 1,
  'LOW RISK': 2,
};

const MITIGATION_STATUS_RANK: Record<'Open' | 'In Progress' | 'Mitigated', number> = {
  Open: 0,
  'In Progress': 1,
  Mitigated: 2,
};

export function filterMonthlyRiskRows(
  rows: MonthlyRiskAnalysisRow[],
  filters: MonthlyRiskFilterState
): MonthlyRiskAnalysisRow[] {
  const q = filters.search.trim().toLowerCase();

  return rows.filter((row) => {
    if (
      filters.riskClassification !== 'ALL' &&
      row.riskClassification !== filters.riskClassification
    ) {
      return false;
    }
    if (filters.abcClass !== 'ALL' && row.abcClass !== filters.abcClass) return false;
    if (
      filters.mitigationStatus !== 'ALL' &&
      row.mitigationStatus !== filters.mitigationStatus
    ) {
      return false;
    }

    if (filters.pipelineCoverage === 'NEEDS_ORDER') {
      if (row.totalMos >= row.minMosMonths) return false;
    } else if (filters.pipelineCoverage === 'PIPELINE_COVERED') {
      if (row.currentMos >= row.minMosMonths || row.totalMos < row.minMosMonths) return false;
    }

    if (q) {
      const haystack = `${row.skuId} ${row.productName} ${row.unitLabel} ${row.riskClassification} ${row.policyAction} ${row.movementHistoryNote} ${row.mitigationAction} ${row.mitigationOwner} ${row.mitigationStatus} ${row.orderCode ?? ''}`
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }

    return true;
  });
}

export function sortMonthlyRiskRows(
  rows: MonthlyRiskAnalysisRow[],
  criteria: SortCriterion<MonthlyRiskSortKey>[]
): MonthlyRiskAnalysisRow[] {
  if (criteria.length === 0) return [...rows];

  return [...rows].sort((a, b) => {
    for (const { key, direction } of criteria) {
      let cmp = 0;
      const mult = direction === 'asc' ? 1 : -1;

      switch (key) {
        case 'productName':
          cmp =
            a.productName.localeCompare(b.productName, undefined, {
              numeric: true,
              sensitivity: 'base',
            }) * mult;
          break;
        case 'abcClass':
          cmp = a.abcClass.localeCompare(b.abcClass) * mult;
          break;
        case 'nationalSohUnits':
          cmp = (a.nationalSohUnits - b.nationalSohUnits) * mult;
          break;
        case 'amcUnits':
          cmp = (a.amcUnits - b.amcUnits) * mult;
          break;
        case 'minMosMonths':
          cmp = (a.minMosMonths - b.minMosMonths) * mult;
          break;
        case 'minQtyUnits':
          cmp = (a.minQtyUnits - b.minQtyUnits) * mult;
          break;
        case 'maxQtyUnits':
          cmp = (a.maxQtyUnits - b.maxQtyUnits) * mult;
          break;
        case 'currentMos':
          cmp = (a.currentMos - b.currentMos) * mult;
          break;
        case 'totalMos':
          cmp = (a.totalMos - b.totalMos) * mult;
          break;
        case 'riskClassification':
          cmp =
            (MONTHLY_RISK_RANK[a.riskClassification] -
              MONTHLY_RISK_RANK[b.riskClassification]) *
            mult;
          break;
        case 'mitigationStatus':
          cmp =
            (MITIGATION_STATUS_RANK[a.mitigationStatus] -
              MITIGATION_STATUS_RANK[b.mitigationStatus]) *
            mult;
          break;
      }
      if (cmp !== 0) return cmp;
    }

    return a.productName.localeCompare(b.productName, undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  });
}

// ============================================================================
// CSV Export & Import for Monthly Stock Status & Risk Mitigation Plan
// Aligned with Standard Inventory Schema (SKU ID, Product, Short Name, ABC Class,
// Unit, Linked Order Code, National SOH, Monthly AMC, Pipeline Units, etc.)
// ============================================================================

export const MONTHLY_RISK_CSV_BANNER =
  'DKT Ethiopia – Monthly Stock Status Analysis with Risk Mitigation Plan';

export function exportMonthlyRiskCsv(rows: MonthlyRiskAnalysisRow[]): string {
  const headers = [
    'S/N',
    'SKU ID',
    'Product',
    'Short Name',
    'ABC Class',
    'Unit',
    'Linked Order Code',
    'National SOH',
    'Monthly AMC',
    'Pipeline Units',
    'Expiry Alerts',
    'Flagged Batch',
    'Min MOS (Safety)',
    'Min Quantity (Reorder Point)',
    'Max MOS (Policy)',
    'Max Quantity (Capacity Limit)',
    'Current MOS',
    'Total MOS (Incl. Pipeline)',
    'Risk Classification',
    'Policy Recommended Action',
    'Movement History Note',
    'Risk Mitigation Plan',
    'Mitigation Owner',
    'Target Date',
    'Mitigation Status',
  ];

  const lines = [
    [MONTHLY_RISK_CSV_BANNER, ...Array(headers.length - 1).fill('')].map(escapeCsvCell).join(','),
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row, idx) =>
      [
        idx + 1,
        row.skuId,
        row.productName,
        row.shortName,
        row.abcClass,
        row.unitLabel,
        row.orderCode ?? '',
        row.nationalSohUnits,
        row.amcUnits,
        row.pipelineUnits,
        row.expiryAlertsCount,
        row.flaggedBatch ?? '',
        row.minMosMonths,
        row.minQtyUnits,
        row.maxMosMonths,
        row.maxQtyUnits,
        row.currentMos,
        row.totalMos,
        row.riskClassification,
        row.policyAction,
        row.movementHistoryNote,
        row.mitigationAction,
        row.mitigationOwner,
        row.targetCompletionDate,
        row.mitigationStatus,
      ]
        .map(escapeCsvCell)
        .join(',')
    ),
  ];

  return lines.join('\n');
}

export function exportMonthlyRiskTemplateCsv(
  skus: StockSku[],
  overrides: Record<string, MonthlyRiskOverride> = {}
): string {
  if (skus.length > 0) {
    return exportMonthlyRiskCsv(buildMonthlyRiskRows(skus.slice(0, 3), overrides));
  }
  const sampleSkus: StockSku[] = [
    recomputeSkuMetrics(
      {
        id: 'choice-oc-pills',
        name: 'CHOICE Oc Pills',
        shortName: 'CHOICE Pills',
        abcClass: 'A',
        unitLabel: 'Cycles',
        orderCode: 'ORD-01',
        nationalSohUnits: 694030,
        amcUnits: 373134,
        nationalMos: 1.86,
        pipelineUnits: 1500000,
        pipelineMos: 4.02,
        totalMos: 5.88,
        riskLevel: 'High Risk',
        expiryAlertsCount: 4,
        actionNote: 'Expedite DKT Central WH receiving and redistribute to zero-SOH regional hubs.',
        regions: [],
      },
      { deriveTotalsFromRegions: false }
    ),
    recomputeSkuMetrics(
      {
        id: 'levoplants-trocars',
        name: 'LEVOPLANT WITH TROCARS',
        shortName: 'LEVOPLANT',
        abcClass: 'A',
        unitLabel: 'Units',
        nationalSohUnits: 251550,
        amcUnits: 19500,
        nationalMos: 12.9,
        pipelineUnits: 0,
        pipelineMos: 0,
        totalMos: 12.9,
        riskLevel: 'Overstock',
        expiryAlertsCount: 2,
        flaggedBatch: 'Batch #LV-2708',
        actionNote: 'Pause new POs and redistribute excess stock across hubs.',
        regions: [],
      },
      { deriveTotalsFromRegions: false }
    ),
  ];
  return exportMonthlyRiskCsv(
    buildMonthlyRiskRows(sampleSkus, {
      'choice-oc-pills': {
        minMosMonths: 6,
        movementHistoryNote: 'Standard 6m safety stock (Item Mov History)',
        mitigationAction: 'Complete DKT Central WH receiving and dispatch immediately to regional hubs.',
        mitigationOwner: 'Procurement & Inventory',
        mitigationStatus: 'In Progress',
      },
    })
  );
}

export interface MonthlyRiskCsvImportResult {
  nextSkus: StockSku[];
  nextOverrides: Record<string, MonthlyRiskOverride>;
  updatedCount: number;
  addedCount: number;
  skippedCount: number;
  riskUpdatedCount: number;
  errors: string[];
  previewRows: ImportPreviewRow[];
}

export function parseMonthlyRiskCsv(
  csvText: string,
  skus: StockSku[],
  existingOverrides: Record<string, MonthlyRiskOverride>
): MonthlyRiskCsvImportResult {
  const rawLines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (rawLines.length < 2) {
    return {
      nextSkus: skus,
      nextOverrides: existingOverrides,
      updatedCount: 0,
      addedCount: 0,
      skippedCount: 0,
      riskUpdatedCount: 0,
      errors: ['CSV file must contain a header row and at least one product row.'],
      previewRows: [],
    };
  }

  const headerIdx = rawLines.findIndex((line) => {
    const cells = parseCsvLine(line).map((c) => c.toLowerCase().trim());
    const hasIdentity =
      cells.some((c) => c.includes('product') || c.includes('item name') || c === 'item') ||
      cells.some((c) => c.includes('sku id') || c.includes('product id'));
    if (!hasIdentity) return false;
    return (
      cells.some((c) => c.includes('min mos') || c.includes('mitigation') || c.includes('risk classification')) ||
      cells.some(
        (c) =>
          c.includes('national soh') ||
          c.includes('national stock') ||
          c.includes('monthly amc') ||
          c === 'amc' ||
          c === 'total' ||
          c === 'unit' ||
          c === 'uom' ||
          c === 'cwh' ||
          c === 'adama'
      )
    );
  });

  if (headerIdx === -1 || headerIdx >= rawLines.length - 1) {
    return {
      nextSkus: skus,
      nextOverrides: existingOverrides,
      updatedCount: 0,
      addedCount: 0,
      skippedCount: 0,
      riskUpdatedCount: 0,
      errors: [
        'Could not locate Monthly Stock & Risk or Standard Inventory columns (expected Product / SKU ID with National SOH, Monthly AMC, Unit, or Min MOS / Mitigation headers).',
      ],
      previewRows: [],
    };
  }

  const headers = parseCsvLine(rawLines[headerIdx]).map((h) => h.toLowerCase().trim());
  const findCol = (...candidates: string[]) => {
    for (const cand of candidates) {
      const exact = headers.findIndex((h) => h === cand);
      if (exact >= 0) return exact;
    }
    return headers.findIndex((h) => candidates.some((c) => h.includes(c)));
  };

  const skuIdIdx = findCol('sku id', 'product id', 'code');
  const productIdx = findCol('product', 'item name', 'sku name', 'product name', 'item');
  const minMosIdx = findCol('min mos (safety)', 'min mos', 'safety stock min', 'safety stock');
  const movNoteIdx = findCol('movement history note', 'movement history');
  const mitigationIdx = findCol('risk mitigation plan', 'mitigation action', 'mitigation plan');
  const ownerIdx = findCol('mitigation owner', 'owner');
  const targetDateIdx = findCol('target date', 'target completion');
  const statusIdx = findCol('mitigation status');

  const hasStockSignal = headers.some((h) =>
    [
      'unit',
      'uom',
      'total',
      'national soh',
      'national stock',
      'soh',
      'monthly amc',
      'amc',
      'pipeline units',
      'adama',
      'addis ababa',
      'bahir dar',
      'dessie',
      'dire dawa',
      'hawassa',
      'jimma',
      'cwh',
    ].some((sig) => h === sig || h.includes(sig))
  );

  let nextSkus = skus;
  let stockUpdatedIds = new Set<string>();
  let stockAddedIds = new Set<string>();
  let skippedCount = 0;

  if (hasStockSignal) {
    const stockRes = parseWeeklyStockCsv(csvText, skus);
    if (stockRes.errors.length > 0) {
      return {
        nextSkus: skus,
        nextOverrides: existingOverrides,
        updatedCount: 0,
        addedCount: 0,
        skippedCount: stockRes.skippedCount,
        riskUpdatedCount: 0,
        errors: stockRes.errors,
        previewRows: [],
      };
    }
    nextSkus = stockRes.nextSkus;
    skippedCount = stockRes.skippedCount;
    stockAddedIds = new Set(
      stockRes.previewRows.filter((r) => r.action === 'add').map((r) => r.key)
    );
    stockUpdatedIds = new Set(
      stockRes.previewRows.filter((r) => r.action === 'update').map((r) => r.key)
    );
  }

  const hasRiskColumns =
    minMosIdx >= 0 ||
    movNoteIdx >= 0 ||
    mitigationIdx >= 0 ||
    ownerIdx >= 0 ||
    targetDateIdx >= 0 ||
    statusIdx >= 0;

  const nextOverrides = { ...existingOverrides };
  const riskUpdatedIds = new Set<string>();

  if (hasRiskColumns) {
    for (let i = headerIdx + 1; i < rawLines.length; i += 1) {
      const cells = parseCsvLine(rawLines[i]);
      if (cells.every((c) => !c.trim())) continue;

      const rawId = skuIdIdx >= 0 ? (cells[skuIdIdx] || '').trim() : '';
      const rawName = productIdx >= 0 ? (cells[productIdx] || '').trim() : '';
      if (!rawId && !rawName) continue;
      if (!rawId && /^(total|grand\s*total|sum)$/i.test(rawName)) continue;

      const matchIdx = findBestSkuMatchIndex(nextSkus, rawId, rawName);
      if (matchIdx < 0) continue;
      const matchedSku = nextSkus[matchIdx];

      const current = nextOverrides[matchedSku.id] ?? {
        minMosMonths: MONTHLY_POLICY_DEFAULT_MIN_MOS,
      };

      const parsedMinMos =
        minMosIdx >= 0 ? Number(String(cells[minMosIdx] || '').replace(/[^\d.]/g, '')) : NaN;
      const minMosMonths =
        Number.isFinite(parsedMinMos) && parsedMinMos >= 1 && parsedMinMos <= 11
          ? Math.round(parsedMinMos)
          : current.minMosMonths;

      const rawStatus = statusIdx >= 0 ? (cells[statusIdx] || '').trim() : '';
      const mitigationStatus: 'Open' | 'In Progress' | 'Mitigated' =
        rawStatus === 'In Progress' || rawStatus === 'Mitigated' || rawStatus === 'Open'
          ? rawStatus
          : current.mitigationStatus || 'Open';

      nextOverrides[matchedSku.id] = {
        ...current,
        minMosMonths,
        movementHistoryNote:
          movNoteIdx >= 0 && cells[movNoteIdx]?.trim()
            ? cells[movNoteIdx].trim().slice(0, 160)
            : current.movementHistoryNote,
        mitigationAction:
          mitigationIdx >= 0 && cells[mitigationIdx]?.trim()
            ? cells[mitigationIdx].trim().slice(0, 400)
            : current.mitigationAction,
        mitigationOwner:
          ownerIdx >= 0 && cells[ownerIdx]?.trim()
            ? cells[ownerIdx].trim().slice(0, 80)
            : current.mitigationOwner,
        targetCompletionDate:
          targetDateIdx >= 0 && cells[targetDateIdx]?.trim()
            ? cells[targetDateIdx].trim().slice(0, 32)
            : current.targetCompletionDate,
        mitigationStatus,
        updatedAt: new Date().toISOString().slice(0, 10),
      };
      riskUpdatedIds.add(matchedSku.id);
    }
  }

  const touchedOrderedIds: string[] = [];
  for (const id of [...stockUpdatedIds, ...stockAddedIds, ...riskUpdatedIds]) {
    if (!touchedOrderedIds.includes(id)) touchedOrderedIds.push(id);
  }

  const previewRows: ImportPreviewRow[] = [];
  for (const id of touchedOrderedIds) {
    const sku = nextSkus.find((s) => s.id === id);
    if (!sku) continue;
    const ov = nextOverrides[id];
    const evalResult = evaluateMonthlyPolicyRisk({
      nationalSohUnits: sku.nationalSohUnits,
      amcUnits: sku.amcUnits,
      minMosMonths: ov?.minMosMonths ?? MONTHLY_POLICY_DEFAULT_MIN_MOS,
      maxMosMonths: MONTHLY_POLICY_MAX_MOS,
    });
    upsertPreviewRow(previewRows, {
      key: sku.id,
      label: sku.name,
      action: stockAddedIds.has(sku.id) ? 'add' : 'update',
      detail: `${evalResult.riskClassification} · ${sku.nationalSohUnits.toLocaleString('en-US')} ${sku.unitLabel} · ${evalResult.currentMos.toFixed(1)}m / ${evalResult.minMosMonths}m Min`,
    });
  }

  const updatedSet = new Set(
    touchedOrderedIds.filter((id) => !stockAddedIds.has(id))
  );
  const totalChanges = updatedSet.size + stockAddedIds.size;

  return {
    nextSkus,
    nextOverrides,
    updatedCount: updatedSet.size,
    addedCount: stockAddedIds.size,
    skippedCount,
    riskUpdatedCount: riskUpdatedIds.size,
    errors:
      totalChanges === 0
        ? [
            'No matching or new SKUs found in CSV. Download the Monthly Stock & Risk template or check Product / SKU ID columns.',
          ]
        : [],
    previewRows,
  };
}

