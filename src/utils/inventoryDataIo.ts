import type {
  ProcurementOrder,
  RegionalStockBalance,
  ShipmentStageIndex,
  StockSku,
} from '../types/dashboard';
import {
  CRITICAL_MOS_THRESHOLD,
  POLICY_MAX_MOS,
  POLICY_MIN_MOS,
  SHIPMENT_STAGES,
  applyShipmentStageTransition,
  parseCsvLine,
  round2,
} from './analytics';

export const STANDARD_HUB_BRANCHES = [
  'DKT Central Warehouse',
  'Addis Ababa',
  'Adama',
  'Dire Dawa',
  'Hawassa',
  'Bahir Dar',
  'Mekelle',
  'Jimma',
  'Dessie',
] as const;

export const WEEKLY_STOCK_CSV_BANNER = 'DKT Ethiopia – Weekly Stock Status';
export const PIPELINE_STATUS_CSV_BANNER = 'DKT Ethiopia – Pipeline Shipment Status';

/**
 * Exact column sequence matching the attached DKT Ethiopia Weekly Stock Status CSV.
 * `CWH` maps to internal Central Warehouse (`DKT Central Warehouse`).
 */
export const WEEKLY_STOCK_CSV_BRANCH_COLUMNS = [
  { header: 'Adama', branch: 'Adama' },
  { header: 'Addis Ababa', branch: 'Addis Ababa' },
  { header: 'Bahir Dar', branch: 'Bahir Dar' },
  { header: 'Dessie', branch: 'Dessie' },
  { header: 'Dire Dawa', branch: 'Dire Dawa' },
  { header: 'Hawassa', branch: 'Hawassa' },
  { header: 'Jimma', branch: 'Jimma' },
  { header: 'CWH', branch: 'DKT Central Warehouse' },
] as const;

const BRANCH_HEADER_CANDIDATES: Record<string, string[]> = {
  Adama: ['Adama SOH', 'Adama'],
  'Addis Ababa': ['Addis Ababa SOH', 'Addis Ababa'],
  'Bahir Dar': ['Bahir Dar SOH', 'Bahir Dar'],
  Dessie: ['Dessie SOH', 'Dessie'],
  'Dire Dawa': ['Dire Dawa SOH', 'Dire Dawa'],
  Hawassa: ['Hawassa SOH', 'Hawassa'],
  Jimma: ['Jimma SOH', 'Jimma'],
  Mekelle: ['Mekelle SOH', 'Mekelle'],
  'DKT Central Warehouse': [
    'CWH',
    'CWH SOH',
    'DKT Central Warehouse',
    'DKT Central WH',
    'DKT Central WH SOH',
    'Central Warehouse',
    'Central WH',
    'Jacros Central WH SOH',
    'Jacros Central WH',
  ],
};

const PRODUCT_ALIAS_MATCHES: Array<[string, string[]]> = [
  ['hiwot-trust-3pack', ['hiwot trust', 'hiwot trust condom', 'hiwot trust 3 pack condom']],
  ['mela-one', ['mela one', 'mela-one']],
  ['choice-oc-pills', ['choice', 'choice oc pills']],
  ['i-plan', ['i-plan', 'i plan', 'iplan']],
  ['implanon-nxt', ['implanon', 'implanon nxt']],
  ['levoplants-trocars', ['levoplant', 'levoplants', 'levoplant with trocars']],
  ['safe-t-kit', ['safe-t-kit', 'safe t kit', 's-kit']],
  ['lemlem-ors', ['lemlem ors', 'lemlem ors orange']],
];

export function escapeCsvCell(value: string | number | undefined | null): string {
  if (value === undefined || value === null) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let text = String(value);
  // Preserve standalone "-" zero markers in DKT sheets while neutralizing spreadsheet formula injection
  if (text !== '-' && /^[=+\-@\t\r]/.test(text) && !/^-\d+(\.\d+)?$/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function formatDktQuantityCell(value: number | undefined | null): string {
  if (value === undefined || value === null || !Number.isFinite(value) || value <= 0) {
    return '-';
  }
  return Math.round(value).toLocaleString('en-US');
}

export function slugifySkuId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || `sku-${Date.now()}`;
}

export function computeRegionalStatus(
  sohUnits: number,
  mos: number
): RegionalStockBalance['status'] {
  if (sohUnits <= 0) return 'Stockout';
  if (mos < CRITICAL_MOS_THRESHOLD) return 'Critical';
  if (mos < POLICY_MIN_MOS) return 'Watch';
  if (mos > POLICY_MAX_MOS) return 'Overstock';
  return 'Healthy';
}

export function computeSkuRiskLevel(nationalMos: number): StockSku['riskLevel'] {
  if (nationalMos < CRITICAL_MOS_THRESHOLD) return 'High Risk';
  if (nationalMos < POLICY_MIN_MOS) return 'Watch';
  if (nationalMos > POLICY_MAX_MOS) return 'Overstock';
  return 'Low Risk';
}

/**
 * Normalizes and recalculates all MOS & risk fields on a StockSku based on its regional branches or national totals.
 */
export function recomputeSkuMetrics(
  sku: StockSku,
  options?: { deriveTotalsFromRegions?: boolean }
): StockSku {
  const deriveFromRegions = options?.deriveTotalsFromRegions ?? true;
  const regions = sku.regions.map((r) => {
    const cleanSoh = Math.max(0, Math.round(r.sohUnits));
    const cleanDemand = Math.max(0, Math.round(r.monthlyDemand));
    const mos = cleanDemand > 0 ? round2(cleanSoh / cleanDemand) : cleanSoh > 0 ? 12 : 0;
    return {
      ...r,
      sohUnits: cleanSoh,
      monthlyDemand: cleanDemand,
      mos,
      status: computeRegionalStatus(cleanSoh, mos),
    };
  });

  const regionSumSoh = regions.reduce((acc, r) => acc + r.sohUnits, 0);
  const regionSumDemand = regions.reduce((acc, r) => acc + r.monthlyDemand, 0);

  const nationalSohUnits =
    deriveFromRegions && regions.length > 0
      ? regionSumSoh
      : Math.max(0, Math.round(sku.nationalSohUnits));
  const amcUnits =
    deriveFromRegions && regionSumDemand > 0
      ? regionSumDemand
      : Math.max(1, Math.round(sku.amcUnits));
  const pipelineUnits = Math.max(0, Math.round(sku.pipelineUnits));

  const nationalMos = amcUnits > 0 ? round2(nationalSohUnits / amcUnits) : 0;
  const pipelineMos = amcUnits > 0 ? round2(pipelineUnits / amcUnits) : 0;
  const totalMos = round2(nationalMos + pipelineMos);

  return {
    ...sku,
    nationalSohUnits,
    amcUnits,
    nationalMos,
    pipelineUnits,
    pipelineMos,
    totalMos,
    riskLevel: computeSkuRiskLevel(nationalMos),
    regions,
  };
}

export function createDefaultRegions(
  totalSoh: number,
  totalAmc: number,
  branches: readonly string[] = STANDARD_HUB_BRANCHES
): RegionalStockBalance[] {
  const targetBranches = branches.length > 0 ? branches : STANDARD_HUB_BRANCHES;
  const rawWeights = targetBranches.map((b) =>
    b.toLowerCase().includes('central') || b.toLowerCase().includes('jacros') || b.toLowerCase() === 'cwh'
      ? 0.43
      : b.toLowerCase().includes('addis')
      ? 0.15
      : 0.06
  );
  const weightSum = rawWeights.reduce((a, b) => a + b, 0) || 1;
  const weights = rawWeights.map((w) => w / weightSum);

  let remainingSoh = Math.max(0, Math.round(totalSoh));
  let remainingAmc = Math.max(targetBranches.length, Math.round(totalAmc));

  return targetBranches.map((branch, idx) => {
    const isLast = idx === targetBranches.length - 1;
    const branchSoh = isLast ? remainingSoh : Math.round(totalSoh * weights[idx]);
    const branchAmc = isLast
      ? Math.max(1, remainingAmc)
      : Math.max(1, Math.round(totalAmc * weights[idx]));
    remainingSoh = Math.max(0, remainingSoh - branchSoh);
    remainingAmc = Math.max(0, remainingAmc - branchAmc);
    const mos = branchAmc > 0 ? round2(branchSoh / branchAmc) : 0;
    return {
      branch,
      sohUnits: branchSoh,
      monthlyDemand: branchAmc,
      mos,
      status: computeRegionalStatus(branchSoh, mos),
    };
  });
}

function resolveBranchSohFromSku(sku: StockSku, branchName: string): number {
  const byBranch = new Map(sku.regions.map((r) => [r.branch.toLowerCase(), r.sohUnits]));
  const direct = byBranch.get(branchName.toLowerCase());
  if (direct !== undefined) return direct;
  if (branchName === 'DKT Central Warehouse') {
    return byBranch.get('cwh') ?? byBranch.get('jacros central wh') ?? 0;
  }
  return 0;
}

export function exportWeeklyStockCsv(skus: StockSku[]): string {
  const headers = [
    'S/N',
    'Product',
    'Unit',
    ...WEEKLY_STOCK_CSV_BRANCH_COLUMNS.map((c) => c.header),
    'Total',
  ];

  const colCount = headers.length;
  const bannerRow = [WEEKLY_STOCK_CSV_BANNER, ...Array(colCount - 1).fill('')];
  const blankRow = Array(colCount).fill('');

  const rows = skus.map((sku, idx) => {
    const branchValues = WEEKLY_STOCK_CSV_BRANCH_COLUMNS.map((col) =>
      resolveBranchSohFromSku(sku, col.branch)
    );
    const branchTotal = branchValues.reduce((sum, val) => sum + Math.max(0, Math.round(val)), 0);
    const rowTotal = sku.regions.length > 0 ? branchTotal : Math.max(0, Math.round(sku.nationalSohUnits));

    return [
      idx + 1,
      sku.name,
      sku.unitLabel,
      ...branchValues.map((val) => formatDktQuantityCell(val)),
      formatDktQuantityCell(rowTotal),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [
    bannerRow.map(escapeCsvCell).join(','),
    blankRow.join(','),
    headers.map(escapeCsvCell).join(','),
    ...rows,
  ].join('\n');
}

export function exportWeeklyStockTemplateCsv(skus: StockSku[]): string {
  if (skus.length > 0) {
    return exportWeeklyStockCsv(skus.slice(0, 3));
  }
  const sampleSkus: StockSku[] = [
    recomputeSkuMetrics({
      id: 'hiwot-trust-condom',
      name: 'Hiwot Trust Condom',
      shortName: 'Hiwot Trust',
      abcClass: 'A',
      unitLabel: 'PCS',
      nationalSohUnits: 931104,
      amcUnits: 300000,
      nationalMos: 3.1,
      pipelineUnits: 0,
      pipelineMos: 0,
      totalMos: 3.1,
      riskLevel: 'Watch',
      expiryAlertsCount: 0,
      actionNote: 'Weekly Stock Status sample template row.',
      regions: [
        { branch: 'Adama', sohUnits: 321120, monthlyDemand: 45000, mos: 7.14, status: 'Healthy' },
        { branch: 'Addis Ababa', sohUnits: 0, monthlyDemand: 60000, mos: 0, status: 'Stockout' },
        { branch: 'Bahir Dar', sohUnits: 141552, monthlyDemand: 32000, mos: 4.42, status: 'Watch' },
        { branch: 'Dessie', sohUnits: 83376, monthlyDemand: 24000, mos: 3.47, status: 'Watch' },
        { branch: 'Dire Dawa', sohUnits: 222048, monthlyDemand: 38000, mos: 5.84, status: 'Healthy' },
        { branch: 'Hawassa', sohUnits: 32256, monthlyDemand: 31000, mos: 1.04, status: 'Critical' },
        { branch: 'Jimma', sohUnits: 130752, monthlyDemand: 25000, mos: 5.23, status: 'Healthy' },
        { branch: 'DKT Central Warehouse', sohUnits: 0, monthlyDemand: 45000, mos: 0, status: 'Stockout' },
      ],
    }),
    recomputeSkuMetrics({
      id: 'implanon',
      name: 'Implanon',
      shortName: 'Implanon',
      abcClass: 'A',
      unitLabel: 'EA',
      nationalSohUnits: 424,
      amcUnits: 150,
      nationalMos: 2.83,
      pipelineUnits: 0,
      pipelineMos: 0,
      totalMos: 2.83,
      riskLevel: 'Watch',
      expiryAlertsCount: 0,
      actionNote: 'Weekly Stock Status sample template row.',
      regions: [
        { branch: 'Adama', sohUnits: 5, monthlyDemand: 20, mos: 0.25, status: 'Critical' },
        { branch: 'Addis Ababa', sohUnits: 0, monthlyDemand: 25, mos: 0, status: 'Stockout' },
        { branch: 'Bahir Dar', sohUnits: 0, monthlyDemand: 15, mos: 0, status: 'Stockout' },
        { branch: 'Dessie', sohUnits: 0, monthlyDemand: 12, mos: 0, status: 'Stockout' },
        { branch: 'Dire Dawa', sohUnits: 0, monthlyDemand: 15, mos: 0, status: 'Stockout' },
        { branch: 'Hawassa', sohUnits: 0, monthlyDemand: 15, mos: 0, status: 'Stockout' },
        { branch: 'Jimma', sohUnits: 0, monthlyDemand: 13, mos: 0, status: 'Stockout' },
        { branch: 'DKT Central Warehouse', sohUnits: 419, monthlyDemand: 35, mos: 11.97, status: 'Healthy' },
      ],
    }),
  ];
  return exportWeeklyStockCsv(sampleSkus);
}

function inferUnitFromOrder(order: ProcurementOrder, skus?: StockSku[]): string {
  const matched = skus?.find((s) => s.id === order.skuId);
  if (matched?.unitLabel) return matched.unitLabel;
  const labelMatch = order.quantityLabel.trim().match(/[\d,]+\s+([A-Za-z]+)/);
  if (labelMatch?.[1]) return labelMatch[1];
  return 'PCS';
}

export function exportPipelineShipmentsCsv(
  orders: ProcurementOrder[],
  skus?: StockSku[]
): string {
  const headers = [
    'S/N',
    'Order Code',
    'Product',
    'Unit',
    'Quantity',
    'Risk Tag',
    'Origin',
    'Current Status',
    'Stage',
    'Destination',
    'EDD',
    'Estimated Value (USD)',
    'MOS Lift',
    'Action Guidance',
  ];

  const colCount = headers.length;
  const bannerRow = [PIPELINE_STATUS_CSV_BANNER, ...Array(colCount - 1).fill('')];
  const blankRow = Array(colCount).fill('');

  const rows = orders.map((order, idx) =>
    [
      idx + 1,
      order.orderCode,
      order.skuName,
      inferUnitFromOrder(order, skus),
      formatDktQuantityCell(order.quantityUnits),
      order.riskTag,
      order.origin,
      order.currentStatus,
      SHIPMENT_STAGES[order.stageIndex] ?? 'Plan / LC',
      order.destination,
      order.edd || '-',
      formatDktQuantityCell(order.estimatedValueUsd ?? 0),
      order.mosDelta.toFixed(2),
      order.actionGuidance,
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  return [
    bannerRow.map(escapeCsvCell).join(','),
    blankRow.join(','),
    headers.map(escapeCsvCell).join(','),
    ...rows,
  ].join('\n');
}

export function exportPipelineTemplateCsv(
  orders: ProcurementOrder[],
  skus: StockSku[]
): string {
  if (orders.length > 0) {
    return exportPipelineShipmentsCsv(orders.slice(0, 3), skus);
  }
  const sampleOrders: ProcurementOrder[] = [
    {
      orderCode: 'ORD-01',
      skuId: 'choice',
      skuName: 'Choice',
      abcClass: 'A',
      quantityLabel: '1,500,000 Cycle',
      quantityUnits: 1500000,
      riskTag: 'HIGH RISK',
      origin: 'Senador (Foreign Supplier)',
      currentStatus: 'Arriving to DKT Central Warehouse',
      destination: 'CWH & Regional Branches',
      stageIndex: 4,
      edd: '22-Nov-26',
      mosImpactLabel: '+4.02 MOS',
      mosDelta: 4.02,
      actionGuidance: 'Complete CWH receiving and allocate immediately to zero-stock branches.',
      estimatedValueUsd: 420000,
    },
    {
      orderCode: 'ORD-02',
      skuId: 'hiwot-trust-condom',
      skuName: 'Hiwot Trust Condom',
      abcClass: 'A',
      quantityLabel: '11,059,200 PCS',
      quantityUnits: 11059200,
      riskTag: 'LOW RISK',
      origin: 'Foreign Supplier',
      currentStatus: 'PO Issued · Pre-Shipment',
      destination: 'CWH & National Hubs',
      stageIndex: 1,
      edd: 'Early March 2027',
      mosImpactLabel: '+4.92 MOS',
      mosDelta: 4.92,
      actionGuidance: 'Track supplier shipment milestones against 90-day lead time SLA.',
      estimatedValueUsd: 445000,
    },
  ];
  return exportPipelineShipmentsCsv(sampleOrders, skus);
}

function normalizeHeader(h: string): string {
  return h
    .replace(/\uFEFF/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findColumnIndex(headers: string[], candidates: string[]): number {
  const normalizedHeaders = headers.map(normalizeHeader);
  for (const cand of candidates) {
    const normCand = normalizeHeader(cand);
    if (!normCand) continue;
    const exactIdx = normalizedHeaders.indexOf(normCand);
    if (exactIdx !== -1) return exactIdx;
  }
  for (const cand of candidates) {
    const normCand = normalizeHeader(cand);
    if (!normCand) continue;
    const tokenIdx = normalizedHeaders.findIndex((h) => {
      if (!h) return false;
      const tokens = h.split(' ');
      if (normCand.length < 4) {
        return tokens.includes(normCand);
      }
      return h.includes(normCand);
    });
    if (tokenIdx !== -1) return tokenIdx;
  }
  return -1;
}

function findHeaderRowIndex(
  lines: string[],
  predicate: (cells: string[]) => boolean
): number {
  for (let i = 0; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i]);
    if (cells.every((c) => c === '')) continue;
    if (predicate(cells)) return i;
  }
  return -1;
}

/**
 * Parses a numeric CSV cell. Treats "-", "—", "–" as explicit 0 (DKT spreadsheet convention),
 * and returns null when the cell is genuinely empty so partial CSV updates do not overwrite omitted fields.
 */
function parseOptionalQuantityCell(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[-–—]+$/.test(trimmed)) return 0;
  const cleaned = trimmed.replace(/,/g, '').replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '-') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.max(0, n) : null;
}

function parseNumberCell(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (/^[-–—]+$/.test(trimmed)) return 0;
  const cleaned = trimmed.replace(/,/g, '').replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}

function matchesProductAlias(skuIdOrName: string, incomingName: string): boolean {
  const normExisting = normalizeHeader(skuIdOrName);
  const normIncoming = normalizeHeader(incomingName);
  if (!normExisting || !normIncoming) return false;
  if (normExisting === normIncoming) return true;
  for (const [canonicalId, aliases] of PRODUCT_ALIAS_MATCHES) {
    const existingMatches =
      normExisting === normalizeHeader(canonicalId) ||
      aliases.some((a) => normalizeHeader(a) === normExisting);
    const incomingMatches =
      normIncoming === normalizeHeader(canonicalId) ||
      aliases.some((a) => normalizeHeader(a) === normIncoming);
    if (existingMatches && incomingMatches) return true;
  }
  return false;
}

export function findBestSkuMatchIndex(
  skus: StockSku[],
  rawId: string,
  rawName: string
): number {
  const normId = rawId.trim().toLowerCase();
  const normName = rawName.trim().toLowerCase();

  if (normId) {
    const byId = skus.findIndex((s) => s.id.toLowerCase() === normId);
    if (byId >= 0) return byId;
  }

  if (!normName) return -1;

  // 1. Exact product name match
  const byExactName = skus.findIndex((s) => s.name.trim().toLowerCase() === normName);
  if (byExactName >= 0) return byExactName;

  // 2. Product alias match against canonical SKU name
  const byNameAlias = skus.findIndex((s) => matchesProductAlias(s.name, rawName));
  if (byNameAlias >= 0) return byNameAlias;

  // 3. Exact shortName match
  const byShortName = skus.findIndex((s) => s.shortName.trim().toLowerCase() === normName);
  if (byShortName >= 0) return byShortName;

  // 4. Legacy ID alias fallback only when the SKU's own name aligns with its ID
  return skus.findIndex(
    (s) =>
      matchesProductAlias(s.id, rawName) &&
      (!s.name.trim() ||
        matchesProductAlias(s.id, s.name) ||
        slugifySkuId(s.name) === s.id.toLowerCase())
  );
}

function ensureUniqueSkuId(baseId: string, existingSkus: StockSku[]): string {
  const taken = new Set(existingSkus.map((s) => s.id.toLowerCase()));
  if (!taken.has(baseId.toLowerCase())) return baseId;
  let suffix = 2;
  while (taken.has(`${baseId}-${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${baseId}-${suffix}`;
}

export function upsertPreviewRow(
  previewRows: ImportPreviewRow[],
  entry: ImportPreviewRow
): void {
  const existingIdx = previewRows.findIndex((r) => r.key === entry.key);
  if (existingIdx >= 0) {
    const prevAction = previewRows[existingIdx].action;
    previewRows[existingIdx] = {
      ...entry,
      action: prevAction === 'add' ? 'add' : entry.action,
    };
  } else {
    previewRows.push(entry);
  }
}

export interface ImportPreviewRow {
  key: string;
  label: string;
  action: 'update' | 'add';
  detail: string;
}

export interface StockCsvImportResult {
  nextSkus: StockSku[];
  updatedCount: number;
  addedCount: number;
  skippedCount: number;
  errors: string[];
  previewRows: ImportPreviewRow[];
}

export function parseWeeklyStockCsv(
  csvText: string,
  existingSkus: StockSku[]
): StockCsvImportResult {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      nextSkus: existingSkus,
      updatedCount: 0,
      addedCount: 0,
      skippedCount: 0,
      errors: ['CSV must contain a header row and at least one stock item row.'],
      previewRows: [],
    };
  }

  const headerRowIdx = findHeaderRowIndex(lines, (cells) => {
    const hasNameOrId =
      findColumnIndex(cells, ['Product', 'Item Name', 'SKU Name', 'Product Name', 'Item']) !== -1 ||
      findColumnIndex(cells, ['SKU ID', 'Product ID']) !== -1;
    if (!hasNameOrId) return false;
    const hasStockSignal =
      findColumnIndex(cells, ['Unit', 'UOM', 'Total', 'National SOH', 'Monthly AMC', 'S/N', 'SN']) !== -1 ||
      Object.values(BRANCH_HEADER_CANDIDATES).some(
        (cands) => findColumnIndex(cells, cands) !== -1
      );
    return hasStockSignal;
  });

  if (headerRowIdx === -1 || headerRowIdx >= lines.length - 1) {
    return {
      nextSkus: existingSkus,
      updatedCount: 0,
      addedCount: 0,
      skippedCount: 0,
      errors: [
        'Could not locate Weekly Stock header row. Expected columns such as S/N, Product, Unit, Adama, Addis Ababa, ..., CWH, Total.',
      ],
      previewRows: [],
    };
  }

  const headers = parseCsvLine(lines[headerRowIdx]);
  const colIdx = {
    sn: findColumnIndex(headers, ['S/N', 'SN', 'No']),
    id: findColumnIndex(headers, ['SKU ID', 'Product ID', 'Code']),
    name: findColumnIndex(headers, ['Product', 'Item Name', 'SKU Name', 'Product Name', 'Item']),
    shortName: findColumnIndex(headers, ['Short Name', 'Alias']),
    abcClass: findColumnIndex(headers, ['ABC Class', 'Class', 'Category']),
    unitLabel: findColumnIndex(headers, ['Unit', 'UOM', 'Unit Label']),
    orderCode: findColumnIndex(headers, ['Linked Order Code', 'Order Code', 'PO Code']),
    nationalSoh: findColumnIndex(headers, [
      'Total',
      'National SOH',
      'National Stock (SOH)',
      'Total SOH',
      'SOH',
      'Current Stock',
      'Stock On Hand',
    ]),
    amc: findColumnIndex(headers, ['Monthly AMC', 'AMC', 'Monthly Demand', 'Avg Monthly Demand']),
    pipelineUnits: findColumnIndex(headers, ['Pipeline Units', 'Pipeline', 'Incoming Units', 'Incoming']),
    expiryAlerts: findColumnIndex(headers, ['Expiry Alerts', 'Expiry Count', 'Alerts']),
    flaggedBatch: findColumnIndex(headers, ['Flagged Batch', 'Batch']),
    actionNote: findColumnIndex(headers, ['Action Note', 'Remark', 'Notes', 'Guidance']),
  };

  const branchCols = STANDARD_HUB_BRANCHES.map((branch) => ({
    branch,
    idx: findColumnIndex(headers, BRANCH_HEADER_CANDIDATES[branch] ?? [`${branch} SOH`, branch]),
  }));
  const presentBranchCols = branchCols.filter((bc) => bc.idx >= 0);

  if (colIdx.id === -1 && colIdx.name === -1) {
    return {
      nextSkus: existingSkus,
      updatedCount: 0,
      addedCount: 0,
      skippedCount: lines.length - headerRowIdx - 1,
      errors: ['Missing required column: include "Product" (or "SKU ID" / "Item Name") in the header row.'],
      previewRows: [],
    };
  }

  const nextList = existingSkus.map((s) => ({
    ...s,
    regions: s.regions.map((r) => ({ ...r })),
  }));
  const errors: string[] = [];
  const previewRows: ImportPreviewRow[] = [];
  const updatedIds = new Set<string>();
  const addedIds = new Set<string>();
  let skippedCount = 0;

  for (let i = headerRowIdx + 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    if (cols.every((c) => c === '')) {
      skippedCount += 1;
      continue;
    }

    const rawId = colIdx.id >= 0 ? (cols[colIdx.id] ?? '').trim() : '';
    const rawName = colIdx.name >= 0 ? (cols[colIdx.name] ?? '').trim() : '';
    const rawSn = colIdx.sn >= 0 ? (cols[colIdx.sn] ?? '').trim() : '';

    if (!rawId && !rawName) {
      skippedCount += 1;
      continue;
    }

    // Skip summary footer rows like "Total" when S/N is empty
    if (!rawSn && !rawId && /^(total|grand\s*total|sum)$/i.test(rawName)) {
      skippedCount += 1;
      continue;
    }

    const matchIndex = findBestSkuMatchIndex(nextList, rawId, rawName);

    const existing = matchIndex >= 0 ? nextList[matchIndex] : null;
    const hasBranchCols = presentBranchCols.some(
      (bc) => parseOptionalQuantityCell(cols[bc.idx]) !== null
    );

    const rawSohParsed =
      colIdx.nationalSoh >= 0 ? parseOptionalQuantityCell(cols[colIdx.nationalSoh]) : null;
    const nextSohCell = rawSohParsed !== null ? Math.round(rawSohParsed) : null;

    const rawAmcParsed = colIdx.amc >= 0 ? parseOptionalQuantityCell(cols[colIdx.amc]) : null;
    const nextAmcCell = rawAmcParsed !== null ? Math.max(1, Math.round(rawAmcParsed)) : null;

    const rawPipeParsed =
      colIdx.pipelineUnits >= 0 ? parseOptionalQuantityCell(cols[colIdx.pipelineUnits]) : null;
    const nextPipelineCell = rawPipeParsed !== null ? Math.round(rawPipeParsed) : null;

    if (existing) {
      const targetAmc = nextAmcCell ?? existing.amcUnits;
      const existingBranchMap = new Map(
        existing.regions.map((r) => [r.branch.toLowerCase(), { ...r }])
      );

      // Preserve existing branches or expand with any newly present branches in CSV
      const baseBranches =
        existing.regions.length > 0
          ? existing.regions.map((r) => r.branch)
          : [...STANDARD_HUB_BRANCHES];
      for (const bc of presentBranchCols) {
        if (!baseBranches.some((b) => b.toLowerCase() === bc.branch.toLowerCase())) {
          baseBranches.push(bc.branch);
        }
      }

      let nextRegions: RegionalStockBalance[] = baseBranches.map((branch) => {
        const match = existingBranchMap.get(branch.toLowerCase());
        return (
          match ?? {
            branch,
            sohUnits: 0,
            monthlyDemand: Math.max(1, Math.round(targetAmc / baseBranches.length)),
            mos: 0,
            status: 'Stockout' as const,
          }
        );
      });

      if (hasBranchCols) {
        nextRegions = nextRegions.map((reg) => {
          const bCol = branchCols.find((bc) => bc.branch.toLowerCase() === reg.branch.toLowerCase());
          if (!bCol || bCol.idx < 0) return reg;
          const parsedVal = parseOptionalQuantityCell(cols[bCol.idx]);
          if (parsedVal === null) return reg;
          return { ...reg, sohUnits: Math.round(parsedVal) };
        });
      } else if (nextSohCell !== null && existing.nationalSohUnits > 0) {
        const ratio = nextSohCell / existing.nationalSohUnits;
        let allocated = 0;
        nextRegions = existing.regions.map((reg, idx) => {
          const isLast = idx === existing.regions.length - 1;
          const scaled = isLast
            ? Math.max(0, nextSohCell - allocated)
            : Math.round(reg.sohUnits * ratio);
          allocated += scaled;
          return { ...reg, sohUnits: scaled };
        });
      } else if (nextSohCell !== null) {
        nextRegions = createDefaultRegions(nextSohCell, targetAmc, baseBranches);
      }

      if (nextAmcCell !== null && existing.amcUnits > 0 && nextAmcCell !== existing.amcUnits) {
        const demandRatio = nextAmcCell / existing.amcUnits;
        let allocDemand = 0;
        nextRegions = nextRegions.map((reg, idx) => {
          const isLast = idx === nextRegions.length - 1;
          const scaledDemand = isLast
            ? Math.max(1, nextAmcCell - allocDemand)
            : Math.max(1, Math.round(reg.monthlyDemand * demandRatio));
          allocDemand += scaledDemand;
          return { ...reg, monthlyDemand: scaledDemand };
        });
      }

      const rawAbc = colIdx.abcClass >= 0 ? (cols[colIdx.abcClass] ?? '').trim().toUpperCase() : '';
      const abcClass: StockSku['abcClass'] =
        rawAbc === 'B' || rawAbc === 'C' ? rawAbc : rawAbc === 'A' ? 'A' : existing.abcClass;

      const updated = recomputeSkuMetrics(
        {
          ...existing,
          name: rawName || existing.name,
          shortName:
            (colIdx.shortName >= 0 ? (cols[colIdx.shortName] ?? '').trim() : '') ||
            existing.shortName,
          abcClass,
          unitLabel:
            (colIdx.unitLabel >= 0 ? (cols[colIdx.unitLabel] ?? '').trim() : '') ||
            existing.unitLabel,
          orderCode:
            colIdx.orderCode >= 0
              ? (cols[colIdx.orderCode] ?? '').trim() || existing.orderCode
              : existing.orderCode,
          nationalSohUnits: nextSohCell ?? existing.nationalSohUnits,
          amcUnits: targetAmc,
          pipelineUnits: nextPipelineCell ?? existing.pipelineUnits,
          expiryAlertsCount:
            colIdx.expiryAlerts >= 0 && parseOptionalQuantityCell(cols[colIdx.expiryAlerts]) !== null
              ? Math.round(parseOptionalQuantityCell(cols[colIdx.expiryAlerts])!)
              : existing.expiryAlertsCount,
          flaggedBatch:
            colIdx.flaggedBatch >= 0 && (cols[colIdx.flaggedBatch] ?? '').trim() !== ''
              ? (cols[colIdx.flaggedBatch] ?? '').trim()
              : existing.flaggedBatch,
          actionNote:
            colIdx.actionNote >= 0 && (cols[colIdx.actionNote] ?? '').trim() !== ''
              ? (cols[colIdx.actionNote] ?? '').trim()
              : existing.actionNote,
          regions: nextRegions,
        },
        { deriveTotalsFromRegions: hasBranchCols }
      );

      nextList[matchIndex] = updated;
      if (!addedIds.has(updated.id)) {
        updatedIds.add(updated.id);
      }
      upsertPreviewRow(previewRows, {
        key: updated.id,
        label: updated.name,
        action: addedIds.has(updated.id) ? 'add' : 'update',
        detail: `${updated.nationalSohUnits.toLocaleString()} ${updated.unitLabel} · ${updated.nationalMos.toFixed(2)}m SOH`,
      });
    } else {
      const displayName = rawName || rawId;
      const baseId = rawId ? slugifySkuId(rawId) : slugifySkuId(displayName);
      const newId = ensureUniqueSkuId(baseId, nextList);

      // Determine the branches tracked by this CSV (e.g. 8 locations in attached DKT Weekly Stock CSV)
      const trackedBranches =
        presentBranchCols.length >= 3
          ? presentBranchCols.map((bc) => bc.branch)
          : [...STANDARD_HUB_BRANCHES];

      const branchSohMap = new Map<string, number>();
      let branchSumSoh = 0;
      for (const bc of presentBranchCols) {
        const parsed = parseOptionalQuantityCell(cols[bc.idx]);
        const val = parsed !== null ? Math.round(parsed) : 0;
        branchSohMap.set(bc.branch, val);
        branchSumSoh += val;
      }

      const effectiveSoh = hasBranchCols ? branchSumSoh : nextSohCell ?? 0;
      // When Monthly AMC is omitted in the weekly stock CSV, seed a scaled 3-month placeholder AMC so MOS charts render cleanly until exact AMC is updated
      const amcUnits =
        nextAmcCell ?? (effectiveSoh > 0 ? Math.max(1, Math.round(effectiveSoh / 3)) : 100);

      let regions: RegionalStockBalance[];
      if (hasBranchCols) {
        const base = createDefaultRegions(0, amcUnits, trackedBranches);
        regions = base.map((reg) => {
          const soh = branchSohMap.get(reg.branch) ?? 0;
          const mos = reg.monthlyDemand > 0 ? round2(soh / reg.monthlyDemand) : 0;
          return {
            ...reg,
            sohUnits: soh,
            mos,
            status: computeRegionalStatus(soh, mos),
          };
        });
      } else {
        regions = createDefaultRegions(nextSohCell ?? 0, amcUnits, trackedBranches);
      }

      const rawAbc = colIdx.abcClass >= 0 ? (cols[colIdx.abcClass] ?? '').trim().toUpperCase() : '';
      const abcClass: StockSku['abcClass'] = rawAbc === 'B' || rawAbc === 'C' ? rawAbc : 'A';
      const shortName =
        (colIdx.shortName >= 0 ? (cols[colIdx.shortName] ?? '').trim() : '') ||
        displayName.slice(0, 18);

      const created = recomputeSkuMetrics(
        {
          id: newId,
          name: displayName,
          shortName,
          abcClass,
          unitLabel:
            (colIdx.unitLabel >= 0 ? (cols[colIdx.unitLabel] ?? '').trim() : '') || 'Units',
          orderCode: colIdx.orderCode >= 0 ? (cols[colIdx.orderCode] ?? '').trim() || undefined : undefined,
          nationalSohUnits: effectiveSoh,
          amcUnits,
          nationalMos: 0,
          pipelineUnits: nextPipelineCell ?? 0,
          pipelineMos: 0,
          totalMos: 0,
          riskLevel: 'Watch',
          expiryAlertsCount:
            colIdx.expiryAlerts >= 0
              ? Math.max(0, Math.round(parseNumberCell(cols[colIdx.expiryAlerts], 0)))
              : 0,
          flaggedBatch:
            colIdx.flaggedBatch >= 0 ? (cols[colIdx.flaggedBatch] ?? '').trim() || undefined : undefined,
          actionNote:
            (colIdx.actionNote >= 0 ? (cols[colIdx.actionNote] ?? '').trim() : '') ||
            (nextAmcCell === null
              ? 'Imported via DKT Weekly Stock Status CSV (verify Monthly AMC if needed).'
              : 'Imported via DKT Weekly Stock Status CSV.'),
          regions,
        },
        { deriveTotalsFromRegions: hasBranchCols || nextSohCell === null }
      );

      nextList.push(created);
      addedIds.add(created.id);
      upsertPreviewRow(previewRows, {
        key: created.id,
        label: created.name,
        action: 'add',
        detail: `${created.nationalSohUnits.toLocaleString()} ${created.unitLabel} · ${created.nationalMos.toFixed(2)}m SOH`,
      });
    }
  }

  return {
    nextSkus: nextList,
    updatedCount: updatedIds.size,
    addedCount: addedIds.size,
    skippedCount,
    errors,
    previewRows,
  };
}

export function resolveStageIndexFromInput(
  rawStageIdx?: string,
  rawStageName?: string,
  rawStatus?: string
): ShipmentStageIndex {
  if (rawStageIdx && /^[0-5]$/.test(rawStageIdx.trim())) {
    return Number(rawStageIdx.trim()) as ShipmentStageIndex;
  }
  const combined = `${rawStageName ?? ''} ${rawStatus ?? ''}`.toLowerCase();
  if (combined.includes('received') || combined.includes('grn')) return 5;
  if (combined.includes('central') || combined.includes('jacros') || combined.includes('cwh') || combined.includes('arriving to')) return 4;
  if (combined.includes('port')) return 3;
  if (combined.includes('transit') || combined.includes('shipped') || combined.includes('sea')) return 2;
  if (combined.includes('po issued') || combined.includes('production')) return 1;
  return 0;
}

export function resolveRiskTagFromInput(rawRisk?: string): ProcurementOrder['riskTag'] {
  const norm = (rawRisk ?? '').trim().toUpperCase();
  if (norm.includes('HIGH')) return 'HIGH RISK';
  if (norm.includes('WATCH') || norm.includes('MEDIUM')) return 'WATCH';
  return 'LOW RISK';
}

export function recomputeSkuPipelineTotals(
  skus: StockSku[],
  orders: ProcurementOrder[]
): StockSku[] {
  return skus.map((sku) => {
    const activeOrders = orders.filter((o) => o.skuId === sku.id && o.stageIndex < 5);
    const activePipelineUnits = activeOrders.reduce((acc, o) => acc + o.quantityUnits, 0);
    const hasAnyLinkedOrder = orders.some((o) => o.skuId === sku.id);
    if (!hasAnyLinkedOrder) return sku;
    const nextPipelineUnits = activePipelineUnits;
    const nextPipelineMos = sku.amcUnits > 0 ? round2(nextPipelineUnits / sku.amcUnits) : 0;
    const nextTotalMos = round2(sku.nationalMos + nextPipelineMos);
    return {
      ...sku,
      pipelineUnits: nextPipelineUnits,
      pipelineMos: nextPipelineMos,
      totalMos: nextTotalMos,
    };
  });
}

export interface PipelineCsvImportResult {
  nextOrders: ProcurementOrder[];
  nextSkus: StockSku[];
  updatedCount: number;
  addedCount: number;
  skippedCount: number;
  errors: string[];
  previewRows: ImportPreviewRow[];
}

export function parsePipelineShipmentsCsv(
  csvText: string,
  existingOrders: ProcurementOrder[],
  existingSkus: StockSku[]
): PipelineCsvImportResult {
  const lines = csvText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      nextOrders: existingOrders,
      nextSkus: existingSkus,
      updatedCount: 0,
      addedCount: 0,
      skippedCount: 0,
      errors: ['CSV must contain a header row and at least one shipment row.'],
      previewRows: [],
    };
  }

  const headerRowIdx = findHeaderRowIndex(lines, (cells) => {
    const hasOrderOrProduct =
      findColumnIndex(cells, ['Order Code', 'PO Code', 'Shipment Code', 'Order ID', 'PO']) !== -1 ||
      (findColumnIndex(cells, ['Product', 'Item Name', 'SKU Name', 'Product Name']) !== -1 &&
        findColumnIndex(cells, ['Stage', 'Stage Name', 'Current Status', 'EDD', 'ETA']) !== -1);
    return hasOrderOrProduct;
  });

  if (headerRowIdx === -1 || headerRowIdx >= lines.length - 1) {
    return {
      nextOrders: existingOrders,
      nextSkus: existingSkus,
      updatedCount: 0,
      addedCount: 0,
      skippedCount: 0,
      errors: [
        'Could not locate Pipeline Shipment header row. Include "Order Code" (or "Product" + "Stage"/"EDD") in the header row.',
      ],
      previewRows: [],
    };
  }

  const headers = parseCsvLine(lines[headerRowIdx]);
  const colIdx = {
    sn: findColumnIndex(headers, ['S/N', 'SN', 'No']),
    orderCode: findColumnIndex(headers, ['Order Code', 'PO Code', 'Shipment Code', 'Order ID', 'PO']),
    skuId: findColumnIndex(headers, ['SKU ID', 'Product ID']),
    skuName: findColumnIndex(headers, ['Product', 'Item Name', 'SKU Name', 'Product Name']),
    unitLabel: findColumnIndex(headers, ['Unit', 'UOM']),
    quantityLabel: findColumnIndex(headers, ['Quantity Label', 'Qty Label']),
    quantityUnits: findColumnIndex(headers, ['Quantity Units', 'Quantity', 'Qty', 'Units']),
    riskTag: findColumnIndex(headers, ['Risk Tag', 'Risk', 'Risk Level']),
    origin: findColumnIndex(headers, ['Origin', 'Supplier', 'From']),
    currentStatus: findColumnIndex(headers, ['Current Status', 'Status', 'Shipment Status']),
    destination: findColumnIndex(headers, ['Destination', 'To']),
    stageIndex: findColumnIndex(headers, ['Stage Index (0-5)', 'Stage Index']),
    stageName: findColumnIndex(headers, ['Stage', 'Stage Name', 'Pipeline Stage']),
    edd: findColumnIndex(headers, ['EDD', 'ETA', 'Expected Date']),
    mosDelta: findColumnIndex(headers, ['MOS Lift', 'MOS Delta']),
    mosImpactLabel: findColumnIndex(headers, ['MOS Impact Label', 'MOS Impact']),
    estimatedValueUsd: findColumnIndex(headers, [
      'Estimated Value (USD)',
      'Estimated Value USD',
      'Value USD',
      'USD',
    ]),
    actionGuidance: findColumnIndex(headers, ['Action Guidance', 'Action Note', 'Notes', 'Remark']),
  };

  if (colIdx.orderCode === -1 && colIdx.skuName === -1) {
    return {
      nextOrders: existingOrders,
      nextSkus: existingSkus,
      updatedCount: 0,
      addedCount: 0,
      skippedCount: lines.length - headerRowIdx - 1,
      errors: ['Missing required column: include "Order Code" or "Product" in the header row.'],
      previewRows: [],
    };
  }

  let nextOrders = [...existingOrders];
  let nextSkus = existingSkus.map((s) => ({
    ...s,
    regions: s.regions.map((r) => ({ ...r })),
  }));
  const previewRows: ImportPreviewRow[] = [];
  const updatedOrderCodes = new Set<string>();
  const addedOrderCodes = new Set<string>();
  let skippedCount = 0;

  for (let i = headerRowIdx + 1; i < lines.length; i += 1) {
    const cols = parseCsvLine(lines[i]);
    if (cols.every((c) => c === '')) {
      skippedCount += 1;
      continue;
    }

    const rawSkuName = colIdx.skuName >= 0 ? (cols[colIdx.skuName] ?? '').trim() : '';
    const rawSn = colIdx.sn >= 0 ? (cols[colIdx.sn] ?? '').trim() : '';
    let rawOrderCode = colIdx.orderCode >= 0 ? (cols[colIdx.orderCode] ?? '').trim().toUpperCase() : '';

    if (!rawSn && !rawOrderCode && /^(total|grand\s*total|sum)$/i.test(rawSkuName)) {
      skippedCount += 1;
      continue;
    }

    if (!rawOrderCode && rawSkuName) {
      rawOrderCode = getNextOrderCode(nextOrders);
    }

    if (!rawOrderCode) {
      skippedCount += 1;
      continue;
    }

    const existingIdx = nextOrders.findIndex(
      (o) => o.orderCode.toUpperCase() === rawOrderCode
    );
    const existing = existingIdx >= 0 ? nextOrders[existingIdx] : null;

    const rawSkuId = colIdx.skuId >= 0 ? (cols[colIdx.skuId] ?? '').trim() : '';
    const rawUnit = colIdx.unitLabel >= 0 ? (cols[colIdx.unitLabel] ?? '').trim() : '';

    const matchedSku =
      nextSkus.find((s) => rawSkuId && s.id.toLowerCase() === rawSkuId.toLowerCase()) ??
      nextSkus.find(
        (s) =>
          rawSkuName &&
          (s.name.toLowerCase() === rawSkuName.toLowerCase() ||
            s.shortName.toLowerCase() === rawSkuName.toLowerCase() ||
            matchesProductAlias(s.id, rawSkuName) ||
            matchesProductAlias(s.name, rawSkuName) ||
            rawSkuName.toLowerCase().includes(s.shortName.toLowerCase()))
      ) ??
      (existing ? nextSkus.find((s) => s.id === existing.skuId) : nextSkus[0]);

    const resolvedSkuId = matchedSku?.id ?? rawSkuId ?? existing?.skuId ?? 'custom-sku';
    const resolvedSkuName = rawSkuName || matchedSku?.name || existing?.skuName || rawOrderCode;

    const parsedQty =
      colIdx.quantityUnits >= 0 ? parseOptionalQuantityCell(cols[colIdx.quantityUnits]) : null;
    const quantityUnits =
      parsedQty !== null ? Math.round(parsedQty) : existing?.quantityUnits ?? 0;

    const resolvedUnit = rawUnit || matchedSku?.unitLabel || 'Units';
    const quantityLabel =
      (colIdx.quantityLabel >= 0 ? (cols[colIdx.quantityLabel] ?? '').trim() : '') ||
      existing?.quantityLabel ||
      `${quantityUnits.toLocaleString()} ${resolvedUnit}`;

    const rawStageIdx = colIdx.stageIndex >= 0 ? (cols[colIdx.stageIndex] ?? '').trim() : '';
    const rawStageName = colIdx.stageName >= 0 ? (cols[colIdx.stageName] ?? '').trim() : '';
    const rawStatus = colIdx.currentStatus >= 0 ? (cols[colIdx.currentStatus] ?? '').trim() : '';

    const stageIndex: ShipmentStageIndex =
      rawStageIdx || rawStageName || rawStatus
        ? resolveStageIndexFromInput(rawStageIdx, rawStageName, rawStatus)
        : existing?.stageIndex ?? 0;

    const amc = matchedSku?.amcUnits ?? 10000;
    const parsedMosDelta =
      colIdx.mosDelta >= 0 ? parseOptionalQuantityCell(cols[colIdx.mosDelta]) : null;
    const computedMosDelta =
      parsedMosDelta !== null
        ? round2(parsedMosDelta)
        : existing?.mosDelta ?? (amc > 0 ? round2(quantityUnits / amc) : 0);

    const riskTag: ProcurementOrder['riskTag'] =
      colIdx.riskTag >= 0 && (cols[colIdx.riskTag] ?? '').trim() !== ''
        ? resolveRiskTagFromInput(cols[colIdx.riskTag])
        : stageIndex === 5
        ? 'LOW RISK'
        : existing?.riskTag ?? 'WATCH';

    const rawEdd = colIdx.edd >= 0 ? (cols[colIdx.edd] ?? '').trim() : '';
    const cleanEdd = rawEdd && rawEdd !== '-' ? rawEdd : existing?.edd || 'TBD';

    const parsedUsd =
      colIdx.estimatedValueUsd >= 0
        ? parseOptionalQuantityCell(cols[colIdx.estimatedValueUsd])
        : null;

    const mergedOrder: ProcurementOrder = {
      orderCode: rawOrderCode,
      skuId: resolvedSkuId,
      skuName: resolvedSkuName,
      abcClass: 'A',
      quantityLabel,
      quantityUnits,
      riskTag,
      origin:
        (colIdx.origin >= 0 ? (cols[colIdx.origin] ?? '').trim() : '') ||
        existing?.origin ||
        'Foreign Supplier',
      currentStatus:
        rawStatus || existing?.currentStatus || SHIPMENT_STAGES[stageIndex] || 'Plan / LC',
      destination:
        (colIdx.destination >= 0 ? (cols[colIdx.destination] ?? '').trim() : '') ||
        existing?.destination ||
        'CWH & Regional Branches',
      stageIndex,
      edd: cleanEdd,
      mosImpactLabel:
        (colIdx.mosImpactLabel >= 0 ? (cols[colIdx.mosImpactLabel] ?? '').trim() : '') ||
        existing?.mosImpactLabel ||
        `+${computedMosDelta.toFixed(2)} MOS`,
      mosDelta: computedMosDelta,
      actionGuidance:
        (colIdx.actionGuidance >= 0 ? (cols[colIdx.actionGuidance] ?? '').trim() : '') ||
        existing?.actionGuidance ||
        'Monitor supplier dispatch & port customs clearance.',
      estimatedValueUsd:
        parsedUsd !== null ? Math.round(parsedUsd) : existing?.estimatedValueUsd,
    };

    if (existing) {
      const prevStage = existing.stageIndex;
      nextOrders[existingIdx] = mergedOrder;
      if (prevStage !== stageIndex && (prevStage === 5 || stageIndex === 5)) {
        const tempOrders = nextOrders.map((o, idx) =>
          idx === existingIdx ? { ...o, stageIndex: prevStage } : o
        );
        const transitioned = applyShipmentStageTransition(
          tempOrders,
          nextSkus,
          rawOrderCode,
          stageIndex
        );
        nextSkus = transitioned.skus;
      }
      if (!addedOrderCodes.has(mergedOrder.orderCode)) {
        updatedOrderCodes.add(mergedOrder.orderCode);
      }
      upsertPreviewRow(previewRows, {
        key: mergedOrder.orderCode,
        label: `${mergedOrder.orderCode} · ${mergedOrder.skuName}`,
        action: addedOrderCodes.has(mergedOrder.orderCode) ? 'add' : 'update',
        detail: `${SHIPMENT_STAGES[mergedOrder.stageIndex]} · ${mergedOrder.quantityLabel}`,
      });
    } else {
      nextOrders = [...nextOrders, mergedOrder];
      addedOrderCodes.add(mergedOrder.orderCode);
      upsertPreviewRow(previewRows, {
        key: mergedOrder.orderCode,
        label: `${mergedOrder.orderCode} · ${mergedOrder.skuName}`,
        action: 'add',
        detail: `${SHIPMENT_STAGES[mergedOrder.stageIndex]} · ${mergedOrder.quantityLabel}`,
      });
    }
  }

  nextSkus = recomputeSkuPipelineTotals(nextSkus, nextOrders);

  return {
    nextOrders,
    nextSkus,
    updatedCount: updatedOrderCodes.size,
    addedCount: addedOrderCodes.size,
    skippedCount,
    errors: [],
    previewRows,
  };
}

export function upsertStockSku(existingSkus: StockSku[], input: StockSku): StockSku[] {
  const normalized = recomputeSkuMetrics(input, { deriveTotalsFromRegions: true });
  const idx = existingSkus.findIndex((s) => s.id === normalized.id);
  if (idx >= 0) {
    return existingSkus.map((s, i) => (i === idx ? normalized : s));
  }
  return [...existingSkus, normalized];
}

export function upsertProcurementOrder(
  existingOrders: ProcurementOrder[],
  existingSkus: StockSku[],
  input: ProcurementOrder
): { orders: ProcurementOrder[]; skus: StockSku[] } {
  const idx = existingOrders.findIndex(
    (o) => o.orderCode.toUpperCase() === input.orderCode.toUpperCase()
  );

  let nextOrders: ProcurementOrder[];
  let nextSkus = existingSkus;

  if (idx >= 0) {
    const prevOrder = existingOrders[idx];
    nextOrders = existingOrders.map((o, i) => (i === idx ? input : o));
    if (prevOrder.stageIndex !== input.stageIndex && (prevOrder.stageIndex === 5 || input.stageIndex === 5)) {
      const tempOrders = nextOrders.map((o, i) =>
        i === idx ? { ...o, stageIndex: prevOrder.stageIndex } : o
      );
      const transitioned = applyShipmentStageTransition(
        tempOrders,
        nextSkus,
        input.orderCode,
        input.stageIndex
      );
      nextSkus = transitioned.skus;
    }
  } else {
    nextOrders = [...existingOrders, input];
  }

  nextSkus = recomputeSkuPipelineTotals(nextSkus, nextOrders);
  return { orders: nextOrders, skus: nextSkus };
}

export function getNextOrderCode(orders: ProcurementOrder[]): string {
  let maxNum = 0;
  for (const o of orders) {
    const m = o.orderCode.match(/^ORD-(\d+)$/i);
    if (m) {
      maxNum = Math.max(maxNum, parseInt(m[1], 10));
    }
  }
  const next = maxNum + 1;
  return `ORD-${String(next).padStart(2, '0')}`;
}
