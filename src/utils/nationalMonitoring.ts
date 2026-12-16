import type {
  MonitoringRiskStatus,
  NationalHubStock,
  NationalMonitoringRow,
  NationalMonthlySales,
  ProcurementOrder,
  RegionalStockBalance,
  ShipmentStageIndex,
  SortCriterion,
  StockSku,
} from '../types/dashboard';

export const MONITORING_WORKING_DAYS_BASE = 155;
export const MONITORING_WORKING_DAYS_MONTH = 22;
export const MONITORING_REFERENCE_DATE_ISO = '2026-11-30';

export const MONITORING_HUB_FIELDS: Array<{
  key: keyof NationalHubStock;
  label: string;
  branchName: string;
}> = [
  { key: 'adama', label: 'Adama', branchName: 'Adama' },
  { key: 'addisAbaba', label: 'Addis Ababa', branchName: 'Addis Ababa' },
  { key: 'direDawa', label: 'Dire Dawa', branchName: 'Dire Dawa' },
  { key: 'hawassa', label: 'Hawassa', branchName: 'Hawassa' },
  { key: 'bahirDar', label: 'Bahir Dar', branchName: 'Bahir Dar' },
  { key: 'dessie', label: 'Dessie', branchName: 'Dessie' },
  { key: 'jimma', label: 'Jimma', branchName: 'Jimma' },
  { key: 'centerSoh', label: 'Center SOH', branchName: 'DKT Central Warehouse' },
];

export const MONITORING_SALES_FIELDS: Array<{
  key: keyof NationalMonthlySales;
  label: string;
  inAdAmcWindow: boolean;
}> = [
  { key: 'jan2026', label: 'Jan, 2026', inAdAmcWindow: true },
  { key: 'feb2026', label: 'Feb, 2026', inAdAmcWindow: true },
  { key: 'mar2026', label: 'Mar, 2026', inAdAmcWindow: true },
  { key: 'apr2026', label: 'Apr, 2026', inAdAmcWindow: true },
  { key: 'may2026', label: 'May, 2026', inAdAmcWindow: true },
  { key: 'jun2026', label: 'Jun, 2026', inAdAmcWindow: true },
  { key: 'jul26', label: '26-Jul', inAdAmcWindow: true },
  { key: 'aug26', label: '26-Aug', inAdAmcWindow: true },
  { key: 'sep26', label: '26-Sep', inAdAmcWindow: true },
  { key: 'oct26', label: '26-Oct', inAdAmcWindow: false },
  { key: 'nov26', label: '26-Nov', inAdAmcWindow: false },
];

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function slugifyMonitoringId(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function parseNumericCell(raw: string | number | null | undefined): number {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : 0;
  }
  const str = String(raw ?? '').trim();
  if (!str || str === '-' || str === '—') return 0;
  const cleaned = str.replace(/,/g, '').replace(/\s+/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Full RFC-4180 compliant multiline CSV parser.
 * Handles quoted newlines inside headers/cells and escaped double quotes ("").
 */
export function parseMultilineCsv(csvText: string): string[][] {
  const input = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];

    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && input[i + 1] === '\n') {
        i += 1;
      }
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }

  return rows;
}

export function formatCsvCell(value: string | number | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function computeNationalStock(hubs: NationalHubStock): number {
  return Math.round(
    (hubs.adama || 0) +
      (hubs.addisAbaba || 0) +
      (hubs.direDawa || 0) +
      (hubs.hawassa || 0) +
      (hubs.bahirDar || 0) +
      (hubs.dessie || 0) +
      (hubs.jimma || 0) +
      (hubs.centerSoh || 0)
  );
}

export function computeJanToSepSum(sales: NationalMonthlySales): number {
  return (
    (sales.jan2026 || 0) +
    (sales.feb2026 || 0) +
    (sales.mar2026 || 0) +
    (sales.apr2026 || 0) +
    (sales.may2026 || 0) +
    (sales.jun2026 || 0) +
    (sales.jul26 || 0) +
    (sales.aug26 || 0) +
    (sales.sep26 || 0)
  );
}

export function computeFullMonthlySalesSum(sales: NationalMonthlySales): number {
  return computeJanToSepSum(sales) + (sales.oct26 || 0) + (sales.nov26 || 0);
}

/**
 * Exact AD AMC formula from the DKT Monitoring spreadsheet:
 *   AD AMC = ((SUM(O4:W4)) / (155 - AA4)) * 22
 * where O4:W4 are Jan 2026 through Sep 26, and AA4 is DOS (Days Out of Stock).
 */
export function computeAdAmc(sales: NationalMonthlySales, dosDays: number): number {
  const janToSepSum = computeJanToSepSum(sales);
  const clampedDos = Math.max(0, Math.min(MONITORING_WORKING_DAYS_BASE - 1, dosDays || 0));
  const activeWorkingDays = MONITORING_WORKING_DAYS_BASE - clampedDos;
  if (activeWorkingDays <= 0) return 0;
  return Math.round((janToSepSum / activeWorkingDays) * MONITORING_WORKING_DAYS_MONTH);
}

export function computeAverageSalesFromMonths(sales: NationalMonthlySales): number {
  const sum = computeFullMonthlySalesSum(sales);
  return Math.round(sum / 11);
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function computeProjectedOutOfStockDate(
  nationalStock: number,
  adAmc: number,
  averageSales: number,
  referenceDateIso: string = MONITORING_REFERENCE_DATE_ISO
): string {
  if (nationalStock <= 0) return 'Stockout Now';
  const monthlyRate = adAmc > 0 ? adAmc : averageSales;
  if (monthlyRate <= 0) return 'No Demand';

  const daysRemaining = Math.max(1, Math.round((nationalStock / monthlyRate) * 30.4375));
  if (daysRemaining > 1825) {
    const mos = Math.round(nationalStock / monthlyRate);
    return `>5 yrs (${mos}m)`;
  }

  const base = new Date(`${referenceDateIso}T00:00:00Z`);
  if (Number.isNaN(base.getTime())) return `${daysRemaining} days`;
  base.setUTCDate(base.getUTCDate() + daysRemaining);
  const dd = String(base.getUTCDate()).padStart(2, '0');
  const mmm = MONTH_ABBR[base.getUTCMonth()];
  const yy = String(base.getUTCFullYear()).slice(-2);
  return `${dd}-${mmm}-${yy}`;
}

function parseCalendarDateUtcMs(raw: string | undefined): number | null {
  const cleaned = (raw ?? '').trim();
  if (!cleaned) return null;
  const isoMatch = cleaned.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]) - 1;
    const d = Number(isoMatch[3]);
    const ms = Date.UTC(y, m, d);
    return Number.isFinite(ms) ? ms : null;
  }
  const parsed = Date.parse(cleaned);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Computes Procurement Lead Time in calendar days from Inventory Requested PR Date
 * to Actual Received DKT Central Warehouse Delivery Date.
 */
export function computeProcurementLeadTimeDays(
  prRequestedDate?: string,
  centralWhReceivedDate?: string
): number | null {
  const startMs = parseCalendarDateUtcMs(prRequestedDate);
  const endMs = parseCalendarDateUtcMs(centralWhReceivedDate);
  if (startMs === null || endMs === null) return null;
  return Math.max(0, Math.round((endMs - startMs) / 86_400_000));
}

export function evaluateMonitoringRiskStatus(
  totalMos: number,
  minMos: number,
  maxMos: number
): MonitoringRiskStatus {
  if (totalMos < minMos) return 'HIGH RISK';
  if (totalMos > maxMos) return 'MEDIUM RISK';
  return 'LOW RISK';
}

export function recomputeMonitoringRow(row: NationalMonitoringRow): NationalMonitoringRow {
  const hubs: NationalHubStock = {
    adama: Math.max(0, Math.round(row.hubs.adama || 0)),
    addisAbaba: Math.max(0, Math.round(row.hubs.addisAbaba || 0)),
    direDawa: Math.max(0, Math.round(row.hubs.direDawa || 0)),
    hawassa: Math.max(0, Math.round(row.hubs.hawassa || 0)),
    bahirDar: Math.max(0, Math.round(row.hubs.bahirDar || 0)),
    dessie: Math.max(0, Math.round(row.hubs.dessie || 0)),
    jimma: Math.max(0, Math.round(row.hubs.jimma || 0)),
    centerSoh: Math.max(0, Math.round(row.hubs.centerSoh || 0)),
  };

  const nationalStock = computeNationalStock(hubs);
  const dosDays = Math.max(0, Math.min(154, Math.round(row.dosDays || 0)));
  const adAmc = computeAdAmc(row.monthlySales, dosDays);
  const averageSales =
    typeof row.averageSalesOverride === 'number' && row.averageSalesOverride > 0
      ? Math.round(row.averageSalesOverride)
      : computeAverageSalesFromMonths(row.monthlySales);

  const denominator = averageSales > 0 ? averageSales : adAmc;
  const centralMos = denominator > 0 ? round2(hubs.centerSoh / denominator) : 0;
  const nationalMos = denominator > 0 ? round2(nationalStock / denominator) : 0;
  const pipelineQty = Math.max(0, Math.round(row.pipelineQuantity || 0));
  const pipelineMos = denominator > 0 ? round2(pipelineQty / denominator) : 0;
  const totalMos = round2(nationalMos + pipelineMos);

  const minMos =
    Number.isFinite(row.minMos) && row.minMos >= 1 && row.minMos <= 11
      ? Math.round(row.minMos)
      : 6;
  const maxMos =
    Number.isFinite(row.maxMos) && row.maxMos >= minMos
      ? Math.round(row.maxMos)
      : 12;

  const riskStatus = evaluateMonitoringRiskStatus(totalMos, minMos, maxMos);
  const projectedOutOfStockDate = computeProjectedOutOfStockDate(
    nationalStock,
    adAmc,
    averageSales
  );
  const prRequestedDate = (row.prRequestedDate ?? '').trim();
  const centralWhReceivedDate = (row.centralWhReceivedDate ?? '').trim();
  const procurementLeadTimeDays = computeProcurementLeadTimeDays(
    prRequestedDate,
    centralWhReceivedDate
  );

  return {
    ...row,
    hubs,
    nationalStock,
    dosDays,
    adAmc,
    averageSales,
    projectedOutOfStockDate,
    centralMos,
    nationalMos,
    pipelineQuantity: pipelineQty,
    prRequestedDate,
    centralWhReceivedDate,
    procurementLeadTimeDays,
    pipelineMos,
    totalMos,
    minMos,
    maxMos,
    riskStatus,
  };
}

function normalizeRiskText(raw: string, totalMos: number, minMos: number, maxMos: number): MonitoringRiskStatus {
  const upper = raw.trim().toUpperCase();
  if (upper.includes('HIGH')) return 'HIGH RISK';
  if (upper.includes('MEDIUM') || upper.includes('EXCESS') || upper.includes('OVER')) {
    return 'MEDIUM RISK';
  }
  if (upper.includes('LOW') || upper.includes('OPTIMAL')) return 'LOW RISK';
  return evaluateMonitoringRiskStatus(totalMos, minMos, maxMos);
}

/**
 * Parses the exact 42-column DKT Ethiopia National Stock Status & Pipeline Monitoring CSV
 * (`monthly_stock_d6c09c94.csv`), preserving multiline grouped headers and escaped quotes.
 */
export function parseNationalMonitoringCsv(
  csvText: string,
  existingRows: NationalMonitoringRow[] = []
): {
  rows: NationalMonitoringRow[];
  addedCount: number;
  updatedCount: number;
  errors: string[];
} {
  const matrix = parseMultilineCsv(csvText);
  if (matrix.length < 2) {
    return {
      rows: existingRows,
      addedCount: 0,
      updatedCount: 0,
      errors: ['CSV must contain headers and at least one product data row.'],
    };
  }

  // Locate start of product rows (skip the 1 or 2 header rows)
  let dataStartIndex = matrix.findIndex((cols) => {
    const sno = Number((cols[0] ?? '').trim());
    const item = (cols[1] ?? '').trim();
    return Number.isInteger(sno) && sno > 0 && item.length > 0;
  });

  if (dataStartIndex === -1) {
    // Fallback: skip rows containing "S.No" or "Adama"
    dataStartIndex = matrix.findIndex((cols) => {
      const c0 = (cols[0] ?? '').toLowerCase();
      const c4 = (cols[4] ?? '').toLowerCase();
      return !c0.includes('s.no') && !c4.includes('adama') && (cols[1] ?? '').trim().length > 0;
    });
  }

  if (dataStartIndex === -1) {
    return {
      rows: existingRows,
      addedCount: 0,
      updatedCount: 0,
      errors: ['Unable to detect product data rows. Ensure column A is S.No and column B is Items list.'],
    };
  }

  const existingById = new Map<string, NationalMonitoringRow>();
  const existingByName = new Map<string, NationalMonitoringRow>();
  for (const r of existingRows) {
    existingById.set(r.id, r);
    existingByName.set(r.itemName.trim().toLowerCase(), r);
  }

  const parsedMap = new Map<string, NationalMonitoringRow>();
  let addedCount = 0;
  let updatedCount = 0;
  const errors: string[] = [];

  for (let i = dataStartIndex; i < matrix.length; i += 1) {
    const cols = matrix[i];
    const rawName = (cols[1] ?? '').trim();
    if (!rawName) continue;

    const rawSno = Number((cols[0] ?? '').trim());
    const sNo = Number.isInteger(rawSno) && rawSno > 0 ? rawSno : parsedMap.size + 1;
    const unit = (cols[2] ?? 'Pcs').trim() || 'Pcs';
    const abcRaw = (cols[3] ?? 'A').trim().toUpperCase();
    const abcClass: 'A' | 'B' | 'C' =
      abcRaw === 'B' || abcRaw === 'C' ? abcRaw : 'A';

    const hubs: NationalHubStock = {
      adama: parseNumericCell(cols[4]),
      addisAbaba: parseNumericCell(cols[5]),
      direDawa: parseNumericCell(cols[6]),
      hawassa: parseNumericCell(cols[7]),
      bahirDar: parseNumericCell(cols[8]),
      dessie: parseNumericCell(cols[9]),
      jimma: parseNumericCell(cols[10]),
      centerSoh: parseNumericCell(cols[11]),
    };

    const expiryDate = (cols[13] ?? '').trim();
    const monthlySales: NationalMonthlySales = {
      jan2026: parseNumericCell(cols[14]),
      feb2026: parseNumericCell(cols[15]),
      mar2026: parseNumericCell(cols[16]),
      apr2026: parseNumericCell(cols[17]),
      may2026: parseNumericCell(cols[18]),
      jun2026: parseNumericCell(cols[19]),
      jul26: parseNumericCell(cols[20]),
      aug26: parseNumericCell(cols[21]),
      sep26: parseNumericCell(cols[22]),
      oct26: parseNumericCell(cols[23]),
      nov26: parseNumericCell(cols[24]),
    };

    const csvAvgSales = parseNumericCell(cols[25]);
    const dosDays = parseNumericCell(cols[26]);
    const pipelineQuantity = parseNumericCell(cols[30]);
    const pipelineStatus = (cols[31] ?? '').trim();
    const edd = (cols[32] ?? '').trim();
    const minMosRaw = parseNumericCell(cols[35]);
    const maxMosRaw = parseNumericCell(cols[36]);
    const minMos = minMosRaw >= 1 && minMosRaw <= 11 ? Math.round(minMosRaw) : 6;
    const maxMos = maxMosRaw >= minMos ? Math.round(maxMosRaw) : 12;

    const supplier = (cols[38] ?? '').trim();
    const countryOfOrigin = (cols[39] ?? '').trim();
    const mitigationPlan = (cols[40] ?? '').trim();
    const riskResponseStatus = (cols[41] ?? '').trim();

    const matched = existingByName.get(rawName.toLowerCase()) ?? existingById.get(slugifyMonitoringId(rawName));
    const id = matched?.id ?? (slugifyMonitoringId(rawName) || `item-${sNo}`);
    const prRequestedDate = (cols[42] ?? '').trim() || matched?.prRequestedDate || '';
    const centralWhReceivedDate = (cols[43] ?? '').trim() || matched?.centralWhReceivedDate || '';

    if (!parsedMap.has(id)) {
      if (matched) updatedCount += 1;
      else addedCount += 1;
    }

    const baseRow = recomputeMonitoringRow({
      id,
      sNo,
      itemName: rawName,
      unit,
      abcClass,
      hubs,
      nationalStock: computeNationalStock(hubs),
      expiryDate,
      monthlySales,
      averageSales: csvAvgSales > 0 ? csvAvgSales : computeAverageSalesFromMonths(monthlySales),
      averageSalesOverride: csvAvgSales > 0 ? csvAvgSales : null,
      dosDays,
      adAmc: computeAdAmc(monthlySales, dosDays),
      projectedOutOfStockDate: '',
      centralMos: 0,
      nationalMos: 0,
      pipelineQuantity,
      pipelineStatus,
      edd,
      prRequestedDate,
      centralWhReceivedDate,
      pipelineMos: 0,
      totalMos: 0,
      minMos,
      maxMos,
      riskStatus: 'LOW RISK',
      supplier,
      countryOfOrigin,
      mitigationPlan,
      riskResponseStatus,
    });

    const csvRiskRaw = (cols[37] ?? '').trim();
    if (csvRiskRaw) {
      baseRow.riskStatus = normalizeRiskText(csvRiskRaw, baseRow.totalMos, minMos, maxMos);
    }

    parsedMap.set(id, baseRow);
  }

  // Merge existing rows not in CSV if updating partial batch, otherwise preserve order
  const seenIds = new Set(parsedMap.keys());
  const preservedExisting = existingRows.filter((r) => !seenIds.has(r.id));
  const nextRows = [...Array.from(parsedMap.values()), ...preservedExisting].map((r, idx) => ({
    ...r,
    sNo: idx + 1,
  }));

  if (nextRows.length === 0) {
    errors.push('No valid product rows found in CSV.');
  }

  return {
    rows: nextRows,
    addedCount,
    updatedCount,
    errors,
  };
}

export function exportNationalMonitoringCsv(rows: NationalMonitoringRow[]): string {
  const row1: string[] = [
    'S.No',
    'Items list',
    'Unit',
    'ABC',
    'Stock on Hand',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    'Aggregated Sales Report',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    'Centeral MOS',
    'National MOS',
    'Pipeline information',
    '',
    '',
    '',
    'Total MOS',
    'The Min-Max & Risk Logic',
    '',
    '',
    'Supplier\n(Manufacturer)',
    'Contry of Origine origin',
    'Mitigation plan',
    'Risk response status',
    'PR Requested Date',
    'DKT Central WH Received Date',
    'Procurement Lead Time (Days)',
  ];

  const row2: string[] = [
    '',
    '',
    '',
    '',
    'Adama',
    'Addis Ababa',
    'Dire Dawa',
    'Hawassa',
    'Bahir Dar',
    'Dessie',
    'Jimma',
    'Center SOH',
    'National stock',
    'Expiry Date',
    'Jan, 2026',
    'Feb ,2026',
    'Mar,2026',
    'Apr,2026',
    'May,2026',
    'Jun, 2026',
    '26-Jul',
    '26-Aug',
    '26-Sep',
    '26-Oct',
    '26-Nov',
    'Avarage Sales',
    'DOS',
    'AD AMC',
    '',
    '',
    'Quantity',
    'Pipeline status\n ( procurement and Transit  process stage)',
    'Expected Delivery Date\n(EDD)',
    'Pipeline MOS',
    '',
    'Min\n',
    'Max\n',
    'Risk_Status.',
    '',
    '',
    '',
    '',
    'PR Request',
    'DKT Central WH Delivery',
    'Lead Time (Days)',
  ];

  const dataLines = rows.map((raw, idx) => {
    const r = recomputeMonitoringRow(raw);
    const fmtInt = (val: number) => val.toLocaleString('en-US');
    const cells: Array<string | number> = [
      idx + 1,
      r.itemName,
      r.unit,
      r.abcClass,
      fmtInt(r.hubs.adama),
      fmtInt(r.hubs.addisAbaba),
      fmtInt(r.hubs.direDawa),
      fmtInt(r.hubs.hawassa),
      fmtInt(r.hubs.bahirDar),
      fmtInt(r.hubs.dessie),
      fmtInt(r.hubs.jimma),
      fmtInt(r.hubs.centerSoh),
      fmtInt(r.nationalStock),
      r.expiryDate,
      fmtInt(r.monthlySales.jan2026),
      fmtInt(r.monthlySales.feb2026),
      fmtInt(r.monthlySales.mar2026),
      fmtInt(r.monthlySales.apr2026),
      fmtInt(r.monthlySales.may2026),
      fmtInt(r.monthlySales.jun2026),
      fmtInt(r.monthlySales.jul26),
      fmtInt(r.monthlySales.aug26),
      fmtInt(r.monthlySales.sep26),
      fmtInt(r.monthlySales.oct26),
      fmtInt(r.monthlySales.nov26),
      fmtInt(r.averageSales),
      r.dosDays > 0 ? r.dosDays : '',
      fmtInt(r.adAmc),
      r.centralMos,
      r.nationalMos,
      r.pipelineQuantity > 0 ? fmtInt(r.pipelineQuantity) : '',
      r.pipelineStatus,
      r.edd,
      r.pipelineQuantity > 0 ? r.pipelineMos : r.totalMos === r.nationalMos ? '' : r.pipelineMos,
      r.totalMos,
      r.minMos,
      r.maxMos,
      ` ${r.riskStatus} `,
      r.supplier,
      r.countryOfOrigin,
      r.mitigationPlan,
      r.riskResponseStatus,
      r.prRequestedDate ?? '',
      r.centralWhReceivedDate ?? '',
      r.procurementLeadTimeDays !== null && r.procurementLeadTimeDays !== undefined
        ? r.procurementLeadTimeDays
        : '',
    ];
    return cells.map(formatCsvCell).join(',');
  });

  return [
    row1.map(formatCsvCell).join(','),
    row2.map(formatCsvCell).join(','),
    ...dataLines,
  ].join('\n');
}

export function exportNationalMonitoringTemplateCsv(
  rows: NationalMonitoringRow[]
): string {
  return exportNationalMonitoringCsv(
    rows.length > 0 ? rows : INITIAL_NATIONAL_MONITORING_ROWS
  );
}

function inferPipelineStageIndex(statusText: string): ShipmentStageIndex {
  const s = statusText.toLowerCase();
  if (!s) return 0;
  if (s.includes('received') || s.includes('delivered')) return 5;
  if (s.includes('central') || s.includes('jacros')) return 4;
  if (s.includes('port') || s.includes('djibouti') || s.includes('clearance')) return 3;
  if (s.includes('transit') || s.includes('shipped') || s.includes('vessel')) return 2;
  if (s.includes('purchase order') || s.includes('po issued') || s.includes('issued')) return 1;
  return 0;
}

/**
 * Synchronizes StockSku[] and ProcurementOrder[] from NationalMonitoringRow[] so
 * ExecutiveOverview KPIs, Alerts, PortRefillDrawer, and SMT Presentation stay live.
 */
export function deriveSkusAndOrdersFromMonitoring(rows: NationalMonitoringRow[]): {
  skus: StockSku[];
  orders: ProcurementOrder[];
} {
  const skus: StockSku[] = [];
  const orders: ProcurementOrder[] = [];

  rows.forEach((raw, idx) => {
    const r = recomputeMonitoringRow(raw);
    const amc = r.averageSales > 0 ? r.averageSales : r.adAmc;
    const orderCode = r.pipelineQuantity > 0 ? `ORD-${String(orders.length + 1).padStart(2, '0')}` : undefined;

    const totalBranchShare = amc > 0 ? amc : 1;
    const regions: RegionalStockBalance[] = MONITORING_HUB_FIELDS.map((hf) => {
      const branchSoh = r.hubs[hf.key];
      const estDemand = Math.max(1, Math.round(totalBranchShare / MONITORING_HUB_FIELDS.length));
      const mos = amc > 0 ? round2(branchSoh / estDemand) : 0;
      const status: RegionalStockBalance['status'] =
        branchSoh === 0
          ? 'Stockout'
          : mos < 2
          ? 'Critical'
          : mos < r.minMos
          ? 'Watch'
          : mos > r.maxMos
          ? 'Overstock'
          : 'Healthy';
      return {
        branch: hf.branchName,
        sohUnits: branchSoh,
        monthlyDemand: estDemand,
        mos,
        status,
      };
    });

    const riskLevel: StockSku['riskLevel'] =
      r.riskStatus === 'HIGH RISK'
        ? 'High Risk'
        : r.riskStatus === 'MEDIUM RISK'
        ? 'Overstock'
        : r.nationalMos < r.minMos
        ? 'Watch'
        : 'Low Risk';

    skus.push({
      id: r.id,
      name: r.itemName,
      shortName: r.itemName.length > 22 ? `${r.itemName.slice(0, 20)}…` : r.itemName,
      abcClass: r.abcClass,
      unitLabel: r.unit,
      orderCode,
      nationalSohUnits: r.nationalStock,
      amcUnits: amc,
      nationalMos: r.nationalMos,
      pipelineUnits: r.pipelineQuantity,
      pipelineMos: r.pipelineMos,
      totalMos: r.totalMos,
      riskLevel,
      expiryAlertsCount: r.expiryDate ? 1 : 0,
      flaggedBatch: r.expiryDate ? `Exp ${r.expiryDate}` : undefined,
      actionNote:
        r.mitigationPlan ||
        (r.riskStatus === 'HIGH RISK'
          ? `Below ${r.minMos}m Min MOS (${r.totalMos.toFixed(2)}m total). Initiate urgent replenishment.`
          : r.riskStatus === 'MEDIUM RISK'
          ? `Exceeds ${r.maxMos}m Max MOS (${r.totalMos.toFixed(2)}m total). Defer new orders.`
          : 'Stock within Min–Max policy band.'),
      regions,
    });

    if (r.pipelineQuantity > 0 && orderCode) {
      orders.push({
        orderCode,
        skuId: r.id,
        skuName: r.itemName,
        abcClass: 'A',
        quantityLabel: `${r.pipelineQuantity.toLocaleString('en-US')} ${r.unit}`,
        quantityUnits: r.pipelineQuantity,
        riskTag:
          r.riskStatus === 'HIGH RISK'
            ? 'HIGH RISK'
            : r.nationalMos < r.minMos
            ? 'WATCH'
            : 'LOW RISK',
        origin: r.countryOfOrigin || r.supplier || 'International Supplier',
        currentStatus: r.pipelineStatus || 'Purchase Order Issued',
        destination: 'DKT Central Warehouse',
        stageIndex: inferPipelineStageIndex(r.pipelineStatus),
        edd: r.edd || 'TBD',
        mosImpactLabel: `+${r.pipelineMos.toFixed(2)}m -> ${r.totalMos.toFixed(2)}m Total MOS`,
        mosDelta: r.pipelineMos,
        actionGuidance:
          r.mitigationPlan || `Monitor shipment #${idx + 1} to DKT Central Warehouse.`,
      });
    }
  });

  return { skus, orders };
}

export interface NationalMonitoringFilters {
  search: string;
  riskStatus: 'ALL' | MonitoringRiskStatus;
  abcClass: 'ALL' | 'A' | 'B' | 'C';
  pipelineFilter: 'ALL' | 'WITH_PIPELINE' | 'NO_PIPELINE';
  dosFilter: 'ALL' | 'WITH_DOS';
}

export const DEFAULT_MONITORING_FILTERS: NationalMonitoringFilters = {
  search: '',
  riskStatus: 'ALL',
  abcClass: 'ALL',
  pipelineFilter: 'ALL',
  dosFilter: 'ALL',
};

export function filterNationalMonitoringRows(
  rows: NationalMonitoringRow[],
  filters: NationalMonitoringFilters
): NationalMonitoringRow[] {
  const q = filters.search.trim().toLowerCase();
  return rows.filter((r) => {
    if (filters.riskStatus !== 'ALL' && r.riskStatus !== filters.riskStatus) return false;
    if (filters.abcClass !== 'ALL' && r.abcClass !== filters.abcClass) return false;
    if (filters.pipelineFilter === 'WITH_PIPELINE' && r.pipelineQuantity <= 0) return false;
    if (filters.pipelineFilter === 'NO_PIPELINE' && r.pipelineQuantity > 0) return false;
    if (filters.dosFilter === 'WITH_DOS' && r.dosDays <= 0) return false;
    if (q) {
      const hay = [
        r.itemName,
        r.unit,
        r.abcClass,
        r.expiryDate,
        r.pipelineStatus,
        r.edd,
        r.supplier,
        r.countryOfOrigin,
        r.mitigationPlan,
        r.riskStatus,
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export type MonitoringSortKey =
  | 'sNo'
  | 'itemName'
  | 'abcClass'
  | 'nationalStock'
  | 'averageSales'
  | 'dosDays'
  | 'adAmc'
  | 'centralMos'
  | 'nationalMos'
  | 'pipelineQuantity'
  | 'procurementLeadTimeDays'
  | 'totalMos'
  | 'riskStatus';

const RISK_RANK: Record<MonitoringRiskStatus, number> = {
  'HIGH RISK': 0,
  'MEDIUM RISK': 1,
  'LOW RISK': 2,
};

export function sortNationalMonitoringRows(
  rows: NationalMonitoringRow[],
  criteria: SortCriterion<MonitoringSortKey>[]
): NationalMonitoringRow[] {
  if (criteria.length === 0) return rows;
  return [...rows].sort((a, b) => {
    for (const c of criteria) {
      let cmp = 0;
      switch (c.key) {
        case 'sNo':
          cmp = a.sNo - b.sNo;
          break;
        case 'itemName':
          cmp = a.itemName.localeCompare(b.itemName);
          break;
        case 'abcClass':
          cmp = a.abcClass.localeCompare(b.abcClass);
          break;
        case 'nationalStock':
          cmp = a.nationalStock - b.nationalStock;
          break;
        case 'averageSales':
          cmp = a.averageSales - b.averageSales;
          break;
        case 'dosDays':
          cmp = a.dosDays - b.dosDays;
          break;
        case 'adAmc':
          cmp = a.adAmc - b.adAmc;
          break;
        case 'centralMos':
          cmp = a.centralMos - b.centralMos;
          break;
        case 'nationalMos':
          cmp = a.nationalMos - b.nationalMos;
          break;
        case 'pipelineQuantity':
          cmp = a.pipelineQuantity - b.pipelineQuantity;
          break;
        case 'procurementLeadTimeDays':
          cmp = (a.procurementLeadTimeDays ?? Number.MAX_SAFE_INTEGER) - (b.procurementLeadTimeDays ?? Number.MAX_SAFE_INTEGER);
          break;
        case 'totalMos':
          cmp = a.totalMos - b.totalMos;
          break;
        case 'riskStatus':
          cmp = RISK_RANK[a.riskStatus] - RISK_RANK[b.riskStatus];
          break;
      }
      if (cmp !== 0) {
        return c.direction === 'asc' ? cmp : -cmp;
      }
    }
    return a.sNo - b.sNo;
  });
}

/**
 * Exact seed dataset from attached `monthly_stock_d6c09c94.csv` (13 products).
 */
export const ATTACHED_MONTHLY_STOCK_CSV = `S.No,Items list,Unit,ABC,Stock on Hand,,,,,,,,,,Aggregated Sales Report ,,,,,,,,,,,,,,Centeral MOS,National MOS,Pipeline information,,,,Total MOS,The Min-Max & Risk Logic ,,,"Supplier
(Manufacturer)",Contry of Origine origin,Mitigation plan,Risk response status
,,,,Adama,Addis Ababa,Dire Dawa,Hawassa,Bahir Dar,Dessie,Jimma,Center SOH, National stock ,Expiry Date ,"Jan, 2026","Feb ,2026","Mar,2026","Apr,2026","May,2026","Jun, 2026",26-Jul,26-Aug,26-Sep,26-Oct,26-Nov,Avarage Sales ,DOS,AD AMC,,,Quantity,"Pipeline status
 ( procurement and Transit  process stage)","Expected Delivery Date
(EDD)",Pipeline MOS,,"Min
","Max
",Risk_Status.,,,,
1,CHOICE Oc Pills,Cycle,A,"62,046","19,008","1,782","30,078","23,922","26,946","12,312","1,561,752","1,737,846",29-Jan,"371,250","406,242","454,842","231,174","370,440","314,874","354,726","391,284","426,492","407,700","454,626","380,332",,"471,414",4.11,4.57,"1,500,000",Purchase Order Issued,Mid February,3.943924563,8.51,6,12, LOW RISK ,Senador ,,,
2,DEPOGESTIN INJ.,Cvial,A,"374,980","29,050","25,575","27,050","93,500","70,225","319,925","5,212,600","6,152,905",30-Apr,"130,750","155,920","123,250","30,700","65,950","93,000","51,580","48,075","929,450","400,250","337,325","202,893",,"231,167",26,30.33,,,,,30.33,6,12, MEDIUM RISK ,,,,
3,HIWOT TRUST 3 PACK CONDOM,Pcs,A,"236,448","182,016","222,048","170,496","195,120","187,920","409,680","8,394,624","9,998,352",Jun-31,"1,465,632","1,686,096","2,281,680","791,568","1,322,784","1,243,296","1,370,736","1,685,808","1,214,784","1,558,080","1,201,536","1,462,046",,"1,854,016",5.74,6.84,"11,059,200",Purchase Order Issued,March Beginning,,6.84,6,12, LOW RISK ,,,,
4,IMPLANON NXT,Each,C,55,0,0,0,0,0,0,419,474,28-Mar,90,"4,537",75,0,313,"1,103",132,95,224,299,159,687,,932,0.61,0.69,,,,,0.69,6,12, HIGH RISK ,,,,
5,I-plan,Cycle,A,"5,724","3,510","1,296","6,912",594,"1,134","6,156","132,171","157,497",28-Jun,"29,808","33,318","25,002","13,446","22,032","26,136","22,518","31,752","25,110","23,706","24,624","25,283",,"32,521",5.23,6.23,,,,0,6.23,6,12, LOW RISK ,,,,
6,IUCD Generic,Pcs,A,"80,110","2,430","2,510","27,350","6,257","1,535","53,300","1,456,426","1,629,918",30-Apr,250,"9,590",500,"1,100",400,"1,090",385,1900,7163,4450,5735,"2,683",,"3,176",542.88,607.54,,,,,607.54,6,12, MEDIUM RISK ,,,,
7,LEMLEM ORS ORANGE,Sachet,A,0,"2,200",0,0,"15,060",0,"5,940","1,244,000","1,267,200",28-Aug,"219,820","199,700","143,780","70,580","132,020","116,220","100,580","131,560","67,400","15,820","10,380","119,748",,"167,719",10.39,10.58,,,,0,10.58,5,12, LOW RISK ,,,,
8,LEVEPOPLANT WITH TROCARS,Pcs,C,780,"1,020",350,480,400,480,980,"6,740","11,230",28-Mar,20,"6,980",580,210,140,19,0,170,160,780,470,906,,"1,175",7.44,12.4,,,,,12.4,5,12, MEDIUM RISK ,,,,
9,Mela -One,Pcs,A,"1,280","7,660",0,"11,120","5,960",800,"4,600","658,140","689,560",29-Dec,"565,320","667,660","898,940","303,640","341,000","700,860","436,240","41,280","9,100","369,480","269,020","433,352",60,"917,988",1.52,1.59,"3,900,000.00",Purchase Order Issued,25-Jan-27,8.999612324,10.59,5,12, LOW RISK ,,,,
10,MVA DUBLE VALVE,Pcs,C,17,9,0,15,25,8,9,"4,779","4,862",27-Jul,36,31,636,238,31,32,28,44,52,51,71,118,,160,40.53,41.24,,,,,41.24,6,12, MEDIUM RISK ,,,,
11,SAFE- T-KIT,Pcs,A,"2,862","2,862",0,0,"2,718","1,872",0,"32,202","42,516",28-Aug,"32,716","36,186","52,048","19,318","36,806","55,755","55,794","23,677","2,412",350,"120,960","31,506",60,"72,881",1.02,1.35,"163,000",Purchase Order Issued,"163,000 Expected on January End o February Beginning",5.173584882,6.52,6,12, LOW RISK ,,,,
12,Miso Fem  (Misoprostol) of 12,Tab,C,462,"1,434",516,516,180,534,"1,350","48,036","53,028",27-Aug,0,0,636,"1,218",768,390,156,144,876,"4,516","1,046",870,,594,55.19,60.92,,,,,60.92,6,12, MEDIUM RISK ,,,,
13,"SENSATION ""Ribbed"" Condoms 3pack",Pcs,A,"111,024","250,992","117,216","187,488","151,920","238,896","245,376","10,483,776","11,786,688",30-Jan,"812,304","630,144","968,832","407,376","588,960","506,160","658,080","719,424","673,632","952,848","559,008","691,776",,"846,633",15,17,,,,,17.04,6,12, MEDIUM RISK ,,,,`;

export const INITIAL_NATIONAL_MONITORING_ROWS: NationalMonitoringRow[] =
  parseNationalMonitoringCsv(ATTACHED_MONTHLY_STOCK_CSV, []).rows;

export type AItemCategoryKey = 'EC' | 'Condom' | 'S-Kit';

export interface AItemCategorySummary {
  category: AItemCategoryKey;
  label: string;
  matchedItems: Array<{
    id: string;
    itemName: string;
    nationalMos: number;
    totalMos: number;
    dosDays: number;
  }>;
  totalDosDays: number;
  dosPositiveCount: number;
  minNationalMos: number;
  minTotalMos: number;
  sixMonthScore: 0 | 1;
}

export interface AItemStockoutAutoSummary {
  dosPositiveRows: Array<{
    id: string;
    itemName: string;
    abcClass: 'A' | 'B' | 'C';
    category: AItemCategoryKey | 'Other';
    dosDays: number;
    nationalMos: number;
    totalMos: number;
  }>;
  dosPositiveTotalDays: number;
  dosPositiveItemCount: number;
  aItemDosTotalDays: number;
  formattedDaysActual: string;
  categories: AItemCategorySummary[];
  sixMonthScoreSum: number;
  sixMonthReadinessPct: number;
  formulaExpression: string;
}

export function classifyAItemCategory(itemName: string): AItemCategoryKey | 'Other' {
  const lower = itemName.toLowerCase();
  if (
    lower.includes('mela') ||
    lower.includes('i-plan') ||
    lower.includes('i plan') ||
    lower.includes('postinor') ||
    lower.includes('emergency')
  ) {
    return 'EC';
  }
  if (
    lower.includes('condom') ||
    lower.includes('hiwot') ||
    lower.includes('sensation')
  ) {
    return 'Condom';
  }
  if (
    lower.includes('safe') ||
    lower.includes('s-kit') ||
    lower.includes('skit')
  ) {
    return 'S-Kit';
  }
  return 'Other';
}

const A_ITEM_CATEGORY_ORDER: Array<{ key: AItemCategoryKey; label: string }> = [
  { key: 'EC', label: 'EC (Emergency Contraceptive)' },
  { key: 'Condom', label: 'Condom' },
  { key: 'S-Kit', label: 'S-Kit (SAFE-T-KIT)' },
];

/**
 * Automatically computes K1 A-Item Stock-out Days (EC, Condom & S-Kit) from live
 * National Stock & Pipeline Monitoring rows:
 *  1) DOS > 0d Stock-out Days summation across National Stock & Pipeline items (in Days)
 *  2) 3 A-Item 6-Month Rule: >=6 months MOS = 1, <6 months MOS = 0 -> (s1 + s2 + s3) / 3 * 100
 */
export function computeAItemStockoutSummary(
  rows: NationalMonitoringRow[]
): AItemStockoutAutoSummary {
  const recomputed = rows.map((r) => recomputeMonitoringRow(r));

  const dosPositiveRows = recomputed
    .filter((r) => r.dosDays > 0)
    .map((r) => ({
      id: r.id,
      itemName: r.itemName,
      abcClass: r.abcClass,
      category: classifyAItemCategory(r.itemName),
      dosDays: r.dosDays,
      nationalMos: r.nationalMos,
      totalMos: r.totalMos,
    }));

  const dosPositiveTotalDays = dosPositiveRows.reduce((acc, r) => acc + r.dosDays, 0);
  const aItemDosTotalDays = dosPositiveRows
    .filter((r) => r.category !== 'Other')
    .reduce((acc, r) => acc + r.dosDays, 0);

  const categories: AItemCategorySummary[] = A_ITEM_CATEGORY_ORDER.map(({ key, label }) => {
    const matched = recomputed
      .filter((r) => classifyAItemCategory(r.itemName) === key)
      .map((r) => ({
        id: r.id,
        itemName: r.itemName,
        nationalMos: r.nationalMos,
        totalMos: r.totalMos,
        dosDays: r.dosDays,
      }));

    const totalDosDays = matched.reduce((acc, m) => acc + m.dosDays, 0);
    const dosPositiveCount = matched.filter((m) => m.dosDays > 0).length;
    const minNationalMos =
      matched.length > 0 ? Math.min(...matched.map((m) => m.nationalMos)) : 0;
    const minTotalMos =
      matched.length > 0 ? Math.min(...matched.map((m) => m.totalMos)) : 0;
    const sixMonthScore: 0 | 1 =
      matched.length > 0 && minNationalMos >= 6 && dosPositiveCount === 0 ? 1 : 0;

    return {
      category: key,
      label,
      matchedItems: matched,
      totalDosDays,
      dosPositiveCount,
      minNationalMos,
      minTotalMos,
      sixMonthScore,
    };
  });

  const sixMonthScoreSum = categories.reduce((acc, c) => acc + c.sixMonthScore, 0);
  const sixMonthReadinessPct = Math.round((sixMonthScoreSum / 3) * 1000) / 10;
  const formulaExpression = `(${categories.map((c) => c.sixMonthScore).join(' + ')}) / 3 × 100 = ${sixMonthReadinessPct}%`;

  return {
    dosPositiveRows,
    dosPositiveTotalDays,
    dosPositiveItemCount: dosPositiveRows.length,
    aItemDosTotalDays,
    formattedDaysActual: `${dosPositiveTotalDays} Days`,
    categories,
    sixMonthScoreSum,
    sixMonthReadinessPct,
    formulaExpression,
  };
}

