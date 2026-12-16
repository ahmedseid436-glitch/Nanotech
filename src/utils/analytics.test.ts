import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  applyShipmentStageTransition,
  buildKpiBreakdownDetails,
  calculateOrderRefillPlan,
  computeDepartmentComposites,
  computeExecutiveSummary,
  computeKpiAchievementAndStatus,
  computeStockoutMetrics,
  deriveTrajectoryFromKpis,
  evaluateKpiFormula,
  exportMonthlySpendCsv,
  extractNumericValue,
  getSkuStockoutStats,
  parseKpiCsv,
  parseMonthlySpendCsv,
  summarizeMonthlySpend,
} from './analytics';
import {
  STANDARD_HUB_BRANCHES,
  exportPipelineShipmentsCsv,
  exportPipelineTemplateCsv,
  exportWeeklyStockCsv,
  exportWeeklyStockTemplateCsv,
  getNextOrderCode,
  parsePipelineShipmentsCsv,
  parseWeeklyStockCsv,
  upsertProcurementOrder,
  upsertStockSku,
} from './inventoryDataIo';
import { buildSmtScorecardSummary } from './smtScorecard';
import { buildSmtPresentationPpt } from './exportSmtPpt';
import {
  CLEAN_KPI_SLOTS,
  CLEAN_ROUTINE_TASKS,
  INITIAL_PROCUREMENT_ORDERS,
  INITIAL_ROUTINE_TASKS,
  INITIAL_SMT_REVIEWS,
  INITIAL_SMT_ROSTER,
  INITIAL_STOCK_SKUS,
  KPI_BASELINE_LOOKUP,
  KPI_FORMULA_SPECS,
  KPI_TRAJECTORY_SERIES,
  NATIONAL_DEMAND_SERIES,
  NOV_2026_PDF_KPIS,
  NOV_2026_REF_LIVE_KPIS,
  PIPELINE_CALENDAR_MILESTONES,
} from '../data/dktData';
import {
  DEFAULT_THRESHOLD_CONFIG,
  evaluateThresholdAlerts,
  validateThresholdConfig,
} from './alerts';
import {
  ROLE_DEFINITIONS,
  ROLE_REGISTER_DEPARTMENT_PRESETS,
  getRecommendedRoleForSection,
  isSectionAllowedForRole,
  isValidRoleId,
  resolveLandingSection,
} from './rbac';
import {
  DEFAULT_KPI_FILTERS,
  DEFAULT_ORDER_FILTERS,
  DEFAULT_STOCK_FILTERS,
  filterKpiRecords,
  filterProcurementOrders,
  filterStockSkus,
  sortKpiRecords,
  sortProcurementOrders,
  sortStockSkus,
  toggleMultiSortCriterion,
} from './tableFilters';
import {
  DEFAULT_MONTHLY_RISK_FILTERS,
  buildMonthlyRiskRows,
  evaluateMonthlyPolicyRisk,
  exportMonthlyRiskCsv,
  exportMonthlyRiskTemplateCsv,
  filterMonthlyRiskRows,
  parseMonthlyRiskCsv,
  sortMonthlyRiskRows,
} from './monthlyRisk';
import {
  INITIAL_NATIONAL_MONITORING_ROWS,
  computeAdAmc,
  computeAItemStockoutSummary,
  computeProcurementLeadTimeDays,
  computeProjectedOutOfStockDate,
  deriveSkusAndOrdersFromMonitoring,
  exportNationalMonitoringCsv,
  filterNationalMonitoringRows,
  parseNationalMonitoringCsv,
  recomputeMonitoringRow,
  sortNationalMonitoringRows,
  DEFAULT_MONITORING_FILTERS,
} from './nationalMonitoring';

test('Nov 2026 PDF baseline matches exact SMT executive summary (83.5% mean, 1/3/6 split)', () => {
  const summary = computeExecutiveSummary(NOV_2026_PDF_KPIS);
  assert.equal(summary.corporateTotal, 10);
  assert.equal(summary.corporateMeanPct, 83.5);
  assert.equal(summary.corporateOnTrack, 1);
  assert.equal(summary.corporateWatch, 3);
  assert.equal(summary.corporateAtRisk, 6);
  assert.equal(summary.allTotal, 20);
  assert.equal(summary.allPending, 3);
});

test('Real attached CSV file parses all 20 KPIs, normalizes typos, and reflects 80% SAP Uptime', () => {
  const csvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/kpi__1_new_76c6e648.csv'
  );
  const rawCsv = fs.readFileSync(csvPath, 'utf-8');
  const parsed = parseKpiCsv(rawCsv, KPI_BASELINE_LOOKUP);

  assert.equal(parsed.length, 20);

  const k8 = parsed.find((k) => k.code === 'K8');
  assert.ok(k8);
  assert.equal(k8.actualRaw, '60 Days');
  assert.equal(k8.achievementPct, 50);
  assert.equal(k8.status, 'At Risk');

  const k9 = parsed.find((k) => k.code === 'K9');
  assert.ok(k9);
  assert.equal(k9.actualRaw, '80%');
  assert.equal(k9.achievementPct, 81);
  assert.equal(k9.status, 'At Risk');

  const k14 = parsed.find((k) => k.code === 'K14');
  assert.equal(k14?.status, 'Pending');
  const k16 = parsed.find((k) => k.code === 'K16');
  assert.equal(k16?.status, 'Pending');

  const summary = computeExecutiveSummary(parsed);
  assert.equal(summary.corporateMeanPct, 84.5);
});

test('Departmental composite evaluation matches PDF Page 10 methodology', () => {
  const result = computeDepartmentComposites(NOV_2026_PDF_KPIS, INITIAL_ROUTINE_TASKS);
  assert.equal(result.overallCompositePct, 90.1);
  assert.equal(result.overallTaskRatePct, 100);
  assert.equal(result.topFunction.shortName, 'LOGISTICS');

  const byShort = Object.fromEntries(result.rows.map((r) => [r.shortName, r]));
  assert.equal(byShort.LOGISTICS.compositeScorePct, 96.8);
  assert.equal(byShort.PROCUREMENT.compositeScorePct, 93.4);
  assert.equal(byShort.REGULATORY.compositeScorePct, 71.0);
  assert.equal(byShort['MIS / IT'].compositeScorePct, 88.0);
});

test('Advancing ORD-01 to Received moves pipeline stock into National SOH and clears High Risk', () => {
  const before = INITIAL_STOCK_SKUS.find((s) => s.id === 'choice-oc-pills');
  assert.ok(before);
  assert.equal(before.nationalMos, 1.86);
  assert.equal(before.riskLevel, 'High Risk');

  const { orders, skus } = applyShipmentStageTransition(
    INITIAL_PROCUREMENT_ORDERS,
    INITIAL_STOCK_SKUS,
    'ORD-01',
    5
  );

  const ord1 = orders.find((o) => o.orderCode === 'ORD-01');
  assert.equal(ord1?.stageIndex, 5);

  const after = skus.find((s) => s.id === 'choice-oc-pills');
  assert.ok(after);
  assert.equal(after.nationalMos, 5.88);
  assert.equal(after.pipelineUnits, 0);
  assert.equal(after.riskLevel, 'Low Risk');
});

test('Order refill calculator detects under-min and overstock SKUs accurately', () => {
  const implanon = INITIAL_STOCK_SKUS.find((s) => s.id === 'implanon-nxt')!;
  const refillImplanon = calculateOrderRefillPlan(implanon);
  assert.equal(refillImplanon.postPipelineStatus, 'Under Min (<5 mo)');
  assert.equal(refillImplanon.gapToMinMos, 4.1);
  assert.ok(refillImplanon.recommendedOrderUnits > 190000);

  const levo = INITIAL_STOCK_SKUS.find((s) => s.id === 'levoplants-trocars')!;
  const refillLevo = calculateOrderRefillPlan(levo);
  assert.equal(refillLevo.postPipelineStatus, 'Above Max (>12 mo)');
  assert.equal(refillLevo.recommendedOrderUnits, 0);
});

test('Objective KPI Formula Engine computes K1 and K4 accurately', () => {
  const k1Spec = KPI_FORMULA_SPECS.find((s) => s.code === 'K1')!;
  assert.equal(k1Spec.slaLabel, '0 Days');
  assert.equal(k1Spec.unitSuffix, 'Days');

  const k1Zero = evaluateKpiFormula(k1Spec, { ecDos: 0, condomDos: 0, skitDos: 0 });
  assert.equal(k1Zero.formattedActual, '0 Days');
  assert.equal(k1Zero.achievementPct, 100);
  assert.equal(k1Zero.status, 'On Track');

  const k1Watch = evaluateKpiFormula(k1Spec, { ecDos: 2, condomDos: 0, skitDos: 2 });
  assert.equal(k1Watch.formattedActual, '4 Days');
  assert.equal(k1Watch.achievementPct, 84);
  assert.equal(k1Watch.status, 'Watch');

  const k1AtRisk = evaluateKpiFormula(k1Spec, { ecDos: 60, condomDos: 0, skitDos: 60 });
  assert.equal(k1AtRisk.formattedActual, '120 Days');
  assert.equal(k1AtRisk.status, 'At Risk');

  const k4Spec = KPI_FORMULA_SPECS.find((s) => s.code === 'K4')!;
  const k4Current = evaluateKpiFormula(k4Spec, { num: 832, den: 8 });
  assert.equal(k4Current.computedActual, 104);
  assert.equal(k4Current.achievementPct, 87);
  assert.equal(k4Current.status, 'At Risk');

  const k4OnTrack = evaluateKpiFormula(k4Spec, { num: 704, den: 8 });
  assert.equal(k4OnTrack.computedActual, 88);
  assert.equal(k4OnTrack.achievementPct, 100);
  assert.equal(k4OnTrack.status, 'On Track');
});

test('Threshold alert engine detects critical KPI and stock-out breaches and respects custom overrides', () => {
  const defaultAlerts = evaluateThresholdAlerts(
    NOV_2026_PDF_KPIS,
    INITIAL_STOCK_SKUS,
    DEFAULT_THRESHOLD_CONFIG
  );

  const critKpis = defaultAlerts.filter((a) => a.category === 'kpi' && a.severity === 'critical');
  // In Nov 2026 baseline, K7 (78%), K8 (50%), K9 (71%) are < 80%
  assert.deepEqual(
    critKpis.map((a) => a.code).sort(),
    ['K7', 'K8', 'K9']
  );

  const critMos = defaultAlerts.filter((a) => a.category === 'stock_mos' && a.severity === 'critical');
  // 4 SKUs below 2.0 MOS: LEMLEM ORS, Mela-One, IMPLANON NXT, CHOICE Oc Pills
  assert.equal(critMos.length, 4);

  // Raise critical KPI threshold to 90% and add custom override on K3 (95% vs 96%)
  const stricter = evaluateThresholdAlerts(NOV_2026_PDF_KPIS, INITIAL_STOCK_SKUS, {
    ...DEFAULT_THRESHOLD_CONFIG,
    kpiCriticalPct: 90,
    kpiWatchPct: 95,
    stockCriticalMos: 3.0,
    perKpiMinPct: { K3: 96 },
  });
  assert.ok(stricter.some((a) => a.code === 'K3' && a.severity === 'critical'));
  assert.ok(stricter.some((a) => a.targetId === 'i-plan' && a.category === 'stock_mos' && a.severity === 'critical'));

  // Validation rejects inverted boundaries
  const invalid = validateThresholdConfig({
    ...DEFAULT_THRESHOLD_CONFIG,
    kpiCriticalPct: 92,
    kpiWatchPct: 88,
  });
  assert.equal(invalid.valid, false);
});

test('SMT scorecard reflects updated MIS/IT actuals (80%, 85%, 85%, 1hr up to 2hrs, 95%) replacing No data', () => {
  assert.equal(extractNumericValue('1hr up to 2hrs'), 1.5);

  const summary = buildSmtScorecardSummary('reference', NOV_2026_PDF_KPIS);
  assert.equal(summary.metCount, 6);
  assert.equal(summary.offTargetCount, 13);
  assert.equal(summary.noDataCount, 1);
  assert.equal(summary.reportedCount, 19);
  assert.equal(summary.hitRatePct, 32);

  // Verify every row carries 6-month trendSeries for mini sparklines
  assert.ok(summary.rows.every((r) => Array.isArray(r.trendSeries) && r.trendSeries.length === 6));

  const misIt = summary.byFunction.find((f) => f.functionGroup === 'MIS / IT');
  assert.ok(misIt);
  assert.equal(misIt.met, 1);
  assert.equal(misIt.offTarget, 4);
  assert.equal(misIt.noData, 0);

  const misRows = summary.rows.filter((r) => r.functionGroup === 'MIS / IT');
  assert.deepEqual(
    misRows.map((r) => [r.code, r.actual, r.status]),
    [
      ['K9', '80%', 'Off target'],
      ['K10', '85%', 'Off target'],
      ['K18', '85%', 'Off target'],
      ['K19', '1hr up to 2hrs', 'Met'],
      ['K20', '95%', 'Off target'],
    ]
  );
});

test('Stockout rate calculations accurately report 9-hub portfolio (incl. Dessie) and per-SKU rates', () => {
  assert.equal(STANDARD_HUB_BRANCHES.length, 9);
  assert.ok(STANDARD_HUB_BRANCHES.includes('Dessie'));

  const portfolio = computeStockoutMetrics(INITIAL_STOCK_SKUS);
  assert.equal(portfolio.totalBranchSlots, 72);
  assert.equal(portfolio.stockedOutSlots, 20);
  assert.equal(portfolio.regionalStockoutRatePct, 27.8);
  assert.equal(portfolio.skusWithStockoutCount, 4);
  assert.equal(portfolio.skuStockoutRatePct, 50);

  const melaOne = INITIAL_STOCK_SKUS.find((s) => s.id === 'mela-one')!;
  const melaStats = getSkuStockoutStats(melaOne);
  assert.equal(melaStats.stockedOutBranches, 7);
  assert.equal(melaStats.totalBranches, 9);
  assert.equal(melaStats.stockoutRatePct, 77.8);
  assert.ok(melaStats.stockedOutBranchNames.includes('Dessie'));
});

test('DKT Central Warehouse hub rename, KPI status update sync, and 8-slide PPTX export all work cleanly', async () => {
  // 1. Verify DKT Central Warehouse is the central hub and receives ORD-01 stock
  const choiceBefore = INITIAL_STOCK_SKUS.find((s) => s.id === 'choice-oc-pills')!;
  const centralBefore = choiceBefore.regions.find((r) => r.branch === 'DKT Central Warehouse');
  assert.ok(centralBefore, 'Expected DKT Central Warehouse branch in SKU regions');

  const { skus: updatedSkus } = applyShipmentStageTransition(
    INITIAL_PROCUREMENT_ORDERS,
    INITIAL_STOCK_SKUS,
    'ORD-01',
    5
  );
  const centralAfter = updatedSkus
    .find((s) => s.id === 'choice-oc-pills')!
    .regions.find((r) => r.branch === 'DKT Central Warehouse')!;
  assert.equal(centralAfter.sohUnits, centralBefore.sohUnits + 1500000);

  // 2. Verify updating K16 status propagates immediately to SMT scorecard summary
  const updatedKpis = NOV_2026_PDF_KPIS.map((k) =>
    k.code === 'K16' ? { ...k, actualRaw: '100%', status: 'On Track' as const } : k
  );
  const summaryWithUpdate = buildSmtScorecardSummary('reference', updatedKpis, ['K16']);
  assert.equal(summaryWithUpdate.metCount, 7);
  assert.equal(summaryWithUpdate.noDataCount, 0);

  // 3. Verify 8-slide PowerPoint (.pptx) deck builds a valid binary buffer
  const pptx = buildSmtPresentationPpt({
    scorecardMode: 'reference',
    kpis: updatedKpis,
    userUpdatedCodes: ['K16'],
    skus: INITIAL_STOCK_SKUS,
    orders: INITIAL_PROCUREMENT_ORDERS,
    trajectory: KPI_TRAJECTORY_SERIES,
    demandSeries: NATIONAL_DEMAND_SERIES,
    milestones: PIPELINE_CALENDAR_MILESTONES,
    tasks: INITIAL_ROUTINE_TASKS,
    reviews: INITIAL_SMT_REVIEWS,
  });
  const buffer = await pptx.write({ outputType: 'nodebuffer' });
  assert.ok(Buffer.isBuffer(buffer) && buffer.byteLength > 10000);
  assert.ok(buffer.toString('latin1').includes('ppt/slides/slide8.xml'));
});

test('Weekly stock status CSV export/import uses DKT format and updates/adds SKUs cleanly', () => {
  const exported = exportWeeklyStockCsv(INITIAL_STOCK_SKUS);
  assert.ok(exported.includes('DKT Ethiopia – Weekly Stock Status'));
  assert.ok(
    exported.includes('S/N,Product,Unit,Adama,Addis Ababa,Bahir Dar,Dessie,Dire Dawa,Hawassa,Jimma,CWH,Total')
  );
  assert.ok(exported.includes('CHOICE Oc Pills'));

  // Import CSV that replenishes Dire Dawa & Bahir Dar on CHOICE Oc Pills and adds a new SKU
  const importCsv = [
    'SKU ID,Item Name,Short Name,ABC Class,Unit,National SOH,Monthly AMC,Pipeline Units,Dire Dawa,Bahir Dar',
    'choice-oc-pills,CHOICE Oc Pills,CHOICE Pills,A,Cycles,,373134,1500000,"64,000","62,000"',
    'postpill-ec,Postpill Emergency 1.5mg,Postpill,A,Packs,"120,000","20,000","40,000","15,000","10,000"',
  ].join('\n');

  const res = parseWeeklyStockCsv(importCsv, INITIAL_STOCK_SKUS);
  assert.equal(res.errors.length, 0);
  assert.equal(res.updatedCount, 1);
  assert.equal(res.addedCount, 1);
  assert.equal(res.nextSkus.length, INITIAL_STOCK_SKUS.length + 1);

  const updatedChoice = res.nextSkus.find((s) => s.id === 'choice-oc-pills')!;
  const stats = getSkuStockoutStats(updatedChoice);
  assert.equal(stats.stockedOutBranches, 0);

  const addedSku = res.nextSkus.find((s) => s.id === 'postpill-ec')!;
  assert.ok(addedSku);
  assert.equal(addedSku.amcUnits, 20000);
  assert.ok(addedSku.nationalMos > 0);
});

test('Attached Weekly_stock_status_14_12_2026 CSV imports all 14 products, maps CWH & "-", and round-trips identically', () => {
  const csvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/Weekly_stock_status_14_12_2026_cb6b15ad.csv'
  );
  const rawCsv = fs.readFileSync(csvPath, 'utf-8');
  const res = parseWeeklyStockCsv(rawCsv, []);

  assert.equal(res.errors.length, 0);
  assert.equal(res.addedCount, 14);
  assert.equal(res.nextSkus.length, 14);

  const hiwot = res.nextSkus.find((s) => s.name === 'Hiwot Trust Condom')!;
  assert.ok(hiwot);
  assert.equal(hiwot.unitLabel, 'PCS');
  assert.equal(hiwot.nationalSohUnits, 931104);
  assert.equal(hiwot.regions.length, 8);
  assert.equal(hiwot.regions.find((r) => r.branch === 'Adama')?.sohUnits, 321120);
  assert.equal(hiwot.regions.find((r) => r.branch === 'Addis Ababa')?.sohUnits, 0);
  assert.equal(hiwot.regions.find((r) => r.branch === 'Dessie')?.sohUnits, 83376);
  assert.equal(hiwot.regions.find((r) => r.branch === 'DKT Central Warehouse')?.sohUnits, 0);
  assert.equal(getSkuStockoutStats(hiwot).stockoutRatePct, 25);

  const implanon = res.nextSkus.find((s) => s.name === 'Implanon')!;
  assert.ok(implanon);
  assert.equal(implanon.unitLabel, 'EA');
  assert.equal(implanon.nationalSohUnits, 424);
  assert.equal(implanon.regions.find((r) => r.branch === 'Adama')?.sohUnits, 5);
  assert.equal(implanon.regions.find((r) => r.branch === 'DKT Central Warehouse')?.sohUnits, 419);
  assert.equal(getSkuStockoutStats(implanon).stockedOutBranches, 6);

  const mva = res.nextSkus.find((s) => s.name === 'MVA with Cannula')!;
  assert.equal(mva.unitLabel, 'Set');
  assert.equal(mva.nationalSohUnits, 54);

  // Round-trip export matches DKT CSV structure & re-imports cleanly
  const exported = exportWeeklyStockCsv(res.nextSkus);
  assert.ok(exported.includes('1,Hiwot Trust Condom,PCS,"321,120",-,"141,552","83,376","222,048","32,256","130,752",-,"931,104"'));
  assert.ok(exported.includes('7,Implanon,EA,5,-,-,-,-,-,-,419,424'));
  assert.ok(!exported.includes("'-"));

  const roundTrip = parseWeeklyStockCsv(exported, []);
  assert.equal(roundTrip.errors.length, 0);
  assert.equal(roundTrip.nextSkus.length, 14);
  assert.equal(roundTrip.nextSkus[0].nationalSohUnits, 931104);
  assert.equal(roundTrip.nextSkus[6].nationalSohUnits, 424);

  // Template export on empty state still yields populated DKT header & sample rows
  const emptyTemplate = exportWeeklyStockTemplateCsv([]);
  assert.ok(emptyTemplate.includes('DKT Ethiopia – Weekly Stock Status'));
  assert.ok(emptyTemplate.includes('Hiwot Trust Condom'));
});

test('Pipeline shipment CSV export/import uses DKT format and syncs SKU pipeline totals', () => {
  const exported = exportPipelineShipmentsCsv(INITIAL_PROCUREMENT_ORDERS, INITIAL_STOCK_SKUS);
  assert.ok(exported.includes('DKT Ethiopia – Pipeline Shipment Status'));
  assert.ok(
    exported.includes('S/N,Order Code,Product,Unit,Quantity,Risk Tag,Origin,Current Status,Stage,Destination,EDD,Estimated Value (USD),MOS Lift,Action Guidance')
  );
  assert.ok(exported.includes('ORD-01'));

  const roundTrip = parsePipelineShipmentsCsv(exported, [], INITIAL_STOCK_SKUS);
  assert.equal(roundTrip.errors.length, 0);
  assert.equal(roundTrip.addedCount, INITIAL_PROCUREMENT_ORDERS.length);

  const importCsv = [
    'DKT Ethiopia – Pipeline Shipment Status,,,,,,,,,,,',
    ',,,,,,,,,,,',
    'S/N,Order Code,Product,Unit,Quantity,Stage,Current Status,EDD,Risk Tag',
    '1,ORD-03,Mela-One,Pcs,"2,600,000",To Jacros,Customs Cleared - En Route to Jacros,02-Dec-26,WATCH',
    '2,ORD-09,IMPLANON NXT,Units,"96,000",PO Issued,PO Issued to Merck,15-Mar-27,HIGH RISK',
  ].join('\n');

  const res = parsePipelineShipmentsCsv(
    importCsv,
    INITIAL_PROCUREMENT_ORDERS,
    INITIAL_STOCK_SKUS
  );
  assert.equal(res.errors.length, 0);
  assert.equal(res.updatedCount, 1);
  assert.equal(res.addedCount, 1);
  assert.equal(res.nextOrders.length, INITIAL_PROCUREMENT_ORDERS.length + 1);

  const ord3 = res.nextOrders.find((o) => o.orderCode === 'ORD-03')!;
  assert.equal(ord3.stageIndex, 4);
  assert.equal(ord3.currentStatus, 'Customs Cleared - En Route to Jacros');

  const implanonAfter = res.nextSkus.find((s) => s.id === 'implanon-nxt')!;
  assert.equal(implanonAfter.pipelineUnits, 96000);
  assert.ok(implanonAfter.pipelineMos > 1.9);

  // Template export on empty state yields valid DKT pipeline template
  const emptyPipelineTemplate = exportPipelineTemplateCsv([], INITIAL_STOCK_SKUS);
  assert.ok(emptyPipelineTemplate.includes('DKT Ethiopia – Pipeline Shipment Status'));
  assert.ok(emptyPipelineTemplate.includes('ORD-01'));

  // Direct upsert helpers
  assert.equal(getNextOrderCode(res.nextOrders), 'ORD-10');
  const nextSkusDirect = upsertStockSku(res.nextSkus, implanonAfter);
  assert.equal(nextSkusDirect.length, res.nextSkus.length);
  const directOrderRes = upsertProcurementOrder(res.nextOrders, nextSkusDirect, ord3);
  assert.equal(directOrderRes.orders.length, res.nextOrders.length);
});

test('RBAC role policies unify Supply/Procurement/Regulatory ops, grant CD/DCD full read-only, and isolate Dept SMT to stock & pipeline', () => {
  assert.equal(isValidRoleId('admin'), true);
  assert.equal(isValidRoleId('inventory_fulfillment'), true);
  assert.equal(isValidRoleId('procurement'), true);
  assert.equal(isValidRoleId('regulatory_affairs'), true);
  assert.equal(isValidRoleId('kpi_lead'), true);
  assert.equal(isValidRoleId('smt_readonly'), true);
  assert.equal(isValidRoleId('smt_department'), true);
  assert.equal(isValidRoleId('unknown_role'), false);

  const admin = ROLE_DEFINITIONS.admin;
  assert.equal(admin.defaultLanding, 'overview');
  assert.equal(admin.allowedSections.length, 5);
  assert.equal(admin.permissions.canManageAccess, true);
  assert.equal(admin.permissions.canEditStock, true);
  assert.equal(admin.permissions.canEditPipeline, true);
  assert.equal(admin.permissions.canEditSmtReview, true);
  assert.equal(admin.permissions.isReadOnly, false);
  assert.equal(admin.permissions.hideOperationsKpis, false);

  // Inventory & Fulfillment, Procurement, and Regulatory Affairs share operational stock/pipeline role capabilities (KPIs & 2027 SLA targets are view-only; editable only by Admin & Operation Head)
  for (const opsRoleId of ['inventory_fulfillment', 'procurement', 'regulatory_affairs'] as const) {
    const def = ROLE_DEFINITIONS[opsRoleId];
    assert.equal(def.defaultLanding, 'inventory');
    assert.deepEqual(def.allowedSections, ['inventory', 'kpis', 'calculator']);
    assert.equal(def.permissions.canEditStock, true);
    assert.equal(def.permissions.canEditPipeline, true);
    assert.equal(def.permissions.canEditKpis, false);
    assert.equal(def.permissions.canPresentSmt, false);
    assert.equal(def.permissions.hideOperationsKpis, false);
    assert.deepEqual(def.permissions.editableTaskDepartments, [
      'LOGISTICS & INVENTORY',
      'PROCUREMENT',
      'REGULATORY AFFAIRS',
    ]);
  }

  // Only Admin and Operation Head (kpi_lead) may edit KPIs & 2027 SLA targets
  assert.equal(ROLE_DEFINITIONS.admin.permissions.canEditKpis, true);
  assert.equal(ROLE_DEFINITIONS.kpi_lead.permissions.canEditKpis, true);

  // SMT Executive (CD & Deputy CD): Read-only across all KPIs, stock status, pipeline order status, and SMT Review (cannot Present SMT)
  const smtExec = ROLE_DEFINITIONS.smt_readonly;
  assert.equal(smtExec.defaultLanding, 'overview');
  assert.deepEqual(smtExec.allowedSections, ['overview', 'inventory', 'kpis', 'smt']);
  assert.equal(smtExec.permissions.isReadOnly, true);
  assert.equal(smtExec.permissions.canPresentSmt, false);
  assert.equal(smtExec.permissions.hideOperationsKpis, false);
  assert.equal(smtExec.permissions.canEditSmtReview, false);
  assert.equal(smtExec.permissions.canEditStock, false);
  assert.equal(smtExec.permissions.canEditPipeline, false);
  assert.equal(smtExec.permissions.canEditKpis, false);

  // Operation Head (Assaye) & Admin: Allowed to present SMT deck
  assert.equal(ROLE_DEFINITIONS.admin.permissions.canPresentSmt, true);
  assert.equal(ROLE_DEFINITIONS.kpi_lead.permissions.canPresentSmt, true);

  // Department SMT (Sales, Program, Marketing - HCM removed): Read-only strictly to Weekly Stock & Pipeline, hiding Ops KPIs
  const smtDept = ROLE_DEFINITIONS.smt_department;
  assert.equal(smtDept.defaultLanding, 'inventory');
  assert.deepEqual(smtDept.allowedSections, ['inventory']);
  assert.equal(smtDept.permissions.isReadOnly, true);
  assert.equal(smtDept.permissions.canPresentSmt, false);
  assert.equal(smtDept.permissions.hideOperationsKpis, true);
  assert.equal(smtDept.permissions.canEditStock, false);
  assert.equal(smtDept.permissions.canEditPipeline, false);
  assert.equal(smtDept.permissions.canEditKpis, false);

  assert.equal(isSectionAllowedForRole('inventory_fulfillment', 'kpis'), true);
  assert.equal(isSectionAllowedForRole('smt_readonly', 'overview'), true);
  assert.equal(isSectionAllowedForRole('smt_readonly', 'inventory'), true);
  assert.equal(isSectionAllowedForRole('smt_readonly', 'kpis'), true);
  assert.equal(isSectionAllowedForRole('smt_department', 'inventory'), true);
  assert.equal(isSectionAllowedForRole('smt_department', 'kpis'), false);
  assert.equal(isSectionAllowedForRole('smt_department', 'overview'), false);
  assert.equal(isSectionAllowedForRole('smt_department', 'smt'), false);

  assert.equal(resolveLandingSection('inventory_fulfillment', 'smt'), 'inventory');
  assert.equal(resolveLandingSection('smt_readonly', 'overview'), 'overview');
  assert.equal(resolveLandingSection('smt_readonly', 'inventory'), 'inventory');
  assert.equal(resolveLandingSection('smt_department', 'kpis'), 'inventory');
  assert.equal(getRecommendedRoleForSection('inventory'), 'inventory_fulfillment');
  assert.equal(getRecommendedRoleForSection('smt'), 'smt_readonly');
  assert.equal(getRecommendedRoleForSection('overview'), 'admin');

  // Verify department registration presets map Sales, Program, Marketing to smt_department (HCM removed)
  for (const deptLabel of [
    'Sales (Department SMT)',
    'Program (Department SMT)',
    'Marketing (Department SMT)',
  ]) {
    const preset = ROLE_REGISTER_DEPARTMENT_PRESETS.find((p) => p.label === deptLabel);
    assert.ok(preset, `Missing registration preset for ${deptLabel}`);
    assert.equal(preset.defaultRole, 'smt_department');
    assert.equal(preset.defaultLanding, 'inventory');
  }
  assert.equal(
    ROLE_REGISTER_DEPARTMENT_PRESETS.some((p) => p.label.toLowerCase().includes('hcm')),
    false
  );
});

test('Dessie hub CSV export/import updates Dessie branch SOH cleanly', () => {
  const exported = exportWeeklyStockCsv(INITIAL_STOCK_SKUS);
  assert.ok(exported.includes(',Dessie,'));

  const importCsv = [
    'SKU ID,Product,Short Name,ABC Class,Unit,Monthly AMC,Pipeline Units,Dessie',
    'mela-one,Mela-One,Mela-One,A,Pcs,"433,333","2,600,000","36,000"',
  ].join('\n');

  const res = parseWeeklyStockCsv(importCsv, INITIAL_STOCK_SKUS);
  assert.equal(res.errors.length, 0);
  const mela = res.nextSkus.find((s) => s.id === 'mela-one')!;
  const dessie = mela.regions.find((r) => r.branch === 'Dessie')!;
  assert.equal(dessie.sohUnits, 36000);
  assert.equal(dessie.mos, 2);
});

test('Clean-slate KPI slots start empty without sample figures and build verified breakdown forecasts once updated', () => {
  assert.equal(CLEAN_KPI_SLOTS.length, 20);
  assert.ok(CLEAN_KPI_SLOTS.every((k) => k.status === 'Pending' && k.achievementPct === null));
  assert.ok(CLEAN_ROUTINE_TASKS.every((t) => !t.completed && !t.verified));
  assert.deepEqual(deriveTrajectoryFromKpis(CLEAN_KPI_SLOTS), []);

  const k4Pending = CLEAN_KPI_SLOTS.find((k) => k.code === 'K4')!;
  const pendingBreakdown = buildKpiBreakdownDetails(k4Pending);
  assert.equal(pendingBreakdown.hasRealData, false);
  assert.equal(pendingBreakdown.ytdSummaryLabel, 'Awaiting YTD 2026 Entry');
  assert.equal(pendingBreakdown.quarterlyForecasts.length, 4);
  assert.equal(pendingBreakdown.quarterlyForecasts[0].confidence, 'Awaiting Baseline');

  const k4Verified = {
    ...k4Pending,
    actualRaw: '104 Days',
    actualNumeric: 104,
    achievementPct: 87,
    status: 'At Risk' as const,
    verifiedSourceRef: 'Procurement Tracker FY26 #Q4',
    historicalPoints: [
      { period: 'Q1 2026', actualRaw: '118 Days', achievementPct: 76, targetRaw: '≤90 Days' },
      { period: 'Q2 2026', actualRaw: '112 Days', achievementPct: 80, targetRaw: '≤90 Days' },
      { period: 'Q3 2026', actualRaw: '108 Days', achievementPct: 83, targetRaw: '≤90 Days' },
      { period: 'Q4 2026 / YTD', actualRaw: '104 Days', achievementPct: 87, targetRaw: '≤90 Days' },
    ],
  };
  const verifiedBreakdown = buildKpiBreakdownDetails(k4Verified);
  assert.equal(verifiedBreakdown.hasRealData, true);
  assert.equal(verifiedBreakdown.historicalPoints.length, 4);
  assert.equal(verifiedBreakdown.quarterlyForecasts.length, 4);
  assert.equal(verifiedBreakdown.quarterlyForecasts[0].quarter, 'Q1 2027');
  assert.equal(verifiedBreakdown.quarterlyForecasts[3].projectedAchievementPct, 100);

  const trajectory = deriveTrajectoryFromKpis([k4Verified]);
  assert.equal(trajectory.length, 4);
  assert.equal(trajectory[0].month, 'Q1 2026');
  assert.equal(trajectory[3].procurement, 87);
});

test('Priority SMT access roster grants immediate access to Aditya and Joe and includes full SMT leadership roles', () => {
  const aditya = INITIAL_SMT_ROSTER.find((m) => m.username === 'aditya');
  const joe = INITIAL_SMT_ROSTER.find((m) => m.username === 'joe');
  assert.ok(aditya && aditya.accessGranted && aditya.priority === 'Immediate');
  assert.ok(joe && joe.accessGranted && joe.priority === 'Immediate');

  const expectedRollout = ['cd', 'dcd', 'ops', 'sales', 'marketing', 'programs'];
  for (const uname of expectedRollout) {
    const member = INITIAL_SMT_ROSTER.find((m) => m.username === uname);
    assert.ok(member, `Missing SMT roster slot for ${uname}`);
    assert.equal(member.priority, 'Standard Rollout');
  }
});

test('Monthly procurement and operational spend summary and CSV round-trip compute variances accurately', () => {
  const sampleSpend = [
    {
      month: 'Sep 2026',
      procurementSpendUsd: 260000,
      operationalSpendUsd: 55000,
      budgetCapUsd: 340000,
      sourceRef: 'SAP B1 GL #Sep26',
    },
    {
      month: 'Oct 2026',
      procurementSpendUsd: 310000,
      operationalSpendUsd: 62000,
      budgetCapUsd: 360000,
      sourceRef: 'SAP B1 GL #Oct26',
    },
  ];

  const summary = summarizeMonthlySpend(sampleSpend, INITIAL_PROCUREMENT_ORDERS);
  assert.equal(summary.rows.length, 2);
  assert.equal(summary.totalProcurementUsd, 570000);
  assert.equal(summary.totalOperationalUsd, 117000);
  assert.equal(summary.totalCombinedUsd, 687000);
  assert.equal(summary.totalBudgetCapUsd, 700000);
  assert.equal(summary.budgetUtilizationPct, 98.1);
  assert.equal(summary.rows[0].varianceUsd, 25000);
  assert.equal(summary.rows[1].varianceUsd, -12000);
  assert.ok(summary.activePipelineCommittedUsd > 0);

  const csv = exportMonthlySpendCsv(sampleSpend);
  assert.ok(csv.includes('Sep 2026,260000,55000,315000,340000,SAP B1 GL #Sep26'));
  const imported = parseMonthlySpendCsv(csv, []);
  assert.equal(imported.errors.length, 0);
  assert.equal(imported.addedCount, 2);
  assert.equal(imported.nextPoints[1].operationalSpendUsd, 62000);
});

test('NOV_2026_REF_LIVE_KPIS initializes YTD 2026 Live KPIs across all 4 functions and preserves departmental task RBAC', () => {
  assert.equal(NOV_2026_REF_LIVE_KPIS.length, 20);
  const summary = computeExecutiveSummary(NOV_2026_REF_LIVE_KPIS);
  assert.equal(summary.corporateMeanPct, 84.5);

  const k9 = NOV_2026_REF_LIVE_KPIS.find((k) => k.code === 'K9')!;
  const k18 = NOV_2026_REF_LIVE_KPIS.find((k) => k.code === 'K18')!;
  const k19 = NOV_2026_REF_LIVE_KPIS.find((k) => k.code === 'K19')!;
  const k20 = NOV_2026_REF_LIVE_KPIS.find((k) => k.code === 'K20')!;
  assert.equal(k9.actualRaw, '80%');
  assert.equal(k18.actualRaw, '85%');
  assert.equal(k19.actualRaw, '1hr up to 2hrs');
  assert.equal(k20.actualRaw, '95%');

  const liveScorecard = buildSmtScorecardSummary('live', NOV_2026_REF_LIVE_KPIS);
  assert.equal(liveScorecard.metCount, 6);
  assert.equal(liveScorecard.reportedCount, 19);
  assert.equal(liveScorecard.hitRatePct, 32);

  // Departmental task edit scopes allow unified operational roles across their 3 departments while locking SMT roles
  assert.equal(ROLE_DEFINITIONS.procurement.permissions.canEditDepartmentTasks, true);
  assert.deepEqual(ROLE_DEFINITIONS.procurement.permissions.editableTaskDepartments, [
    'LOGISTICS & INVENTORY',
    'PROCUREMENT',
    'REGULATORY AFFAIRS',
  ]);
  assert.equal(ROLE_DEFINITIONS.inventory_fulfillment.permissions.canEditDepartmentTasks, true);
  assert.deepEqual(ROLE_DEFINITIONS.inventory_fulfillment.permissions.editableTaskDepartments, [
    'LOGISTICS & INVENTORY',
    'PROCUREMENT',
    'REGULATORY AFFAIRS',
  ]);
  assert.equal(ROLE_DEFINITIONS.regulatory_affairs.permissions.canEditDepartmentTasks, true);
  assert.equal(ROLE_DEFINITIONS.smt_readonly.permissions.canEditDepartmentTasks, false);
  assert.deepEqual(ROLE_DEFINITIONS.smt_readonly.permissions.editableTaskDepartments, []);
  assert.equal(ROLE_DEFINITIONS.smt_department.permissions.canEditDepartmentTasks, false);
  assert.deepEqual(ROLE_DEFINITIONS.smt_department.permissions.editableTaskDepartments, []);
  assert.equal(ROLE_DEFINITIONS.admin.permissions.editableTaskDepartments.length, 4);
});

test('Multi-column sorting and advanced search filters work accurately for KPI ledger and inventory tables', () => {
  // 1. Multi-sort stack state transitions
  let stack = toggleMultiSortCriterion<'status' | 'achievementPct'>([], 'status', false);
  assert.deepEqual(stack, [{ key: 'status', direction: 'asc' }]);

  stack = toggleMultiSortCriterion(stack, 'achievementPct', true);
  assert.deepEqual(stack, [
    { key: 'status', direction: 'asc' },
    { key: 'achievementPct', direction: 'asc' },
  ]);

  // Flip second criterion to desc on additive click, then remove on next additive click
  stack = toggleMultiSortCriterion(stack, 'achievementPct', true);
  assert.deepEqual(stack, [
    { key: 'status', direction: 'asc' },
    { key: 'achievementPct', direction: 'desc' },
  ]);
  stack = toggleMultiSortCriterion(stack, 'achievementPct', true);
  assert.deepEqual(stack, [{ key: 'status', direction: 'asc' }]);

  // 2. KPI filtering + multi-column sorting (status asc, achievementPct desc)
  const filteredKpis = filterKpiRecords(NOV_2026_REF_LIVE_KPIS, {
    ...DEFAULT_KPI_FILTERS,
    department: 'PROCUREMENT',
    achievementBand: 'WATCH',
  });
  assert.ok(filteredKpis.length > 0);
  assert.ok(
    filteredKpis.every(
      (k) =>
        k.department === 'PROCUREMENT' &&
        k.achievementPct !== null &&
        k.achievementPct >= 70 &&
        k.achievementPct < 90
    )
  );

  const sortedKpis = sortKpiRecords(NOV_2026_REF_LIVE_KPIS, [
    { key: 'status', direction: 'asc' },
    { key: 'achievementPct', direction: 'desc' },
  ]);
  assert.equal(sortedKpis[0].status, 'At Risk');
  const firstOnTrackIdx = sortedKpis.findIndex((k) => k.status === 'On Track');
  const lastWatchIdx = sortedKpis
    .map((k) => k.status)
    .lastIndexOf('Watch');
  assert.ok(firstOnTrackIdx > lastWatchIdx);

  // 3. Weekly Stock SKU filtering (MOS band & Dessie zero SOH) + multi-column sorting
  const criticalStock = filterStockSkus(INITIAL_STOCK_SKUS, {
    ...DEFAULT_STOCK_FILTERS,
    mosBand: 'CRITICAL',
  });
  assert.ok(criticalStock.every((s) => s.nationalMos < 2.0));

  const dessieZeroStock = filterStockSkus(INITIAL_STOCK_SKUS, {
    ...DEFAULT_STOCK_FILTERS,
    hubStockout: 'BRANCH:Dessie',
  });
  assert.ok(
    dessieZeroStock.every((s) =>
      s.regions.some((r) => r.branch === 'Dessie' && r.sohUnits === 0)
    )
  );

  const sortedSkus = sortStockSkus(INITIAL_STOCK_SKUS, [
    { key: 'abcClass', direction: 'asc' },
    { key: 'nationalMos', direction: 'asc' },
  ]);
  assert.equal(sortedSkus[0].abcClass, 'A');
  const classASkus = sortedSkus.filter((s) => s.abcClass === 'A');
  assert.ok(classASkus.length >= 2);
  assert.ok(classASkus[0].nationalMos <= classASkus[1].nationalMos);

  // 4. Pipeline Shipment Orders filtering & multi-column sorting
  const highRiskOrders = filterProcurementOrders(INITIAL_PROCUREMENT_ORDERS, {
    ...DEFAULT_ORDER_FILTERS,
    riskTag: 'HIGH RISK',
  });
  assert.ok(highRiskOrders.every((o) => o.riskTag === 'HIGH RISK'));

  const sortedOrders = sortProcurementOrders(INITIAL_PROCUREMENT_ORDERS, [
    { key: 'stageIndex', direction: 'desc' },
    { key: 'orderCode', direction: 'asc' },
  ]);
  assert.ok(sortedOrders[0].stageIndex >= sortedOrders[sortedOrders.length - 1].stageIndex);
});

test('Monthly Stock Status Min-Max & Risk Policy evaluates HIGH/MEDIUM/LOW risk and supports CSV round-trip', () => {
  // HIGH RISK: Current Stock < Min Quantity (6m default)
  const highRisk = evaluateMonthlyPolicyRisk({
    nationalSohUnits: 4000,
    amcUnits: 1000,
  });
  assert.equal(highRisk.minQtyUnits, 6000);
  assert.equal(highRisk.maxQtyUnits, 12000);
  assert.equal(highRisk.currentMos, 4);
  assert.equal(highRisk.riskClassification, 'HIGH RISK');
  assert.equal(highRisk.gapToMinUnits, 2000);
  assert.match(highRisk.policyAction, /Immediate Resupply/i);

  // MEDIUM RISK: Current Stock > Max Quantity (>12m)
  const mediumRisk = evaluateMonthlyPolicyRisk({
    nationalSohUnits: 15000,
    amcUnits: 1000,
  });
  assert.equal(mediumRisk.riskClassification, 'MEDIUM RISK');
  assert.equal(mediumRisk.excessOverMaxUnits, 3000);
  assert.match(mediumRisk.policyAction, /Stop ordering/i);

  // LOW RISK: Min Quantity <= Current Stock <= Max Quantity (adjusted Min MOS = 4 from item movement history)
  const lowRisk = evaluateMonthlyPolicyRisk({
    nationalSohUnits: 5000,
    amcUnits: 1000,
    minMosMonths: 4,
  });
  assert.equal(lowRisk.minQtyUnits, 4000);
  assert.equal(lowRisk.riskClassification, 'LOW RISK');
  assert.match(lowRisk.policyAction, /No action required/i);

  // Build rows with item-specific override + test filtering, sorting, and CSV export/import
  const firstSku = INITIAL_STOCK_SKUS[0];
  const rows = buildMonthlyRiskRows(INITIAL_STOCK_SKUS, {
    [firstSku.id]: {
      minMosMonths: 4,
      movementHistoryNote: 'Fast turnover item — 4m safety stock',
      mitigationAction: 'Expedite port clearance and redistribute from CWH',
      mitigationOwner: 'Procurement & Logistics',
      mitigationStatus: 'In Progress',
    },
  });
  assert.equal(rows.length, INITIAL_STOCK_SKUS.length);
  const edited = rows.find((r) => r.skuId === firstSku.id)!;
  assert.equal(edited.minMosMonths, 4);
  assert.equal(edited.mitigationStatus, 'In Progress');

  const highRiskOnly = filterMonthlyRiskRows(rows, {
    ...DEFAULT_MONTHLY_RISK_FILTERS,
    riskClassification: 'HIGH RISK',
  });
  assert.ok(highRiskOnly.every((r) => r.riskClassification === 'HIGH RISK'));

  const sortedRows = sortMonthlyRiskRows(rows, [
    { key: 'riskClassification', direction: 'asc' },
    { key: 'currentMos', direction: 'asc' },
  ]);
  assert.ok(sortedRows.length === rows.length);

  const exportedCsv = exportMonthlyRiskCsv(rows);
  assert.ok(exportedCsv.includes('DKT Ethiopia – Monthly Stock Status Analysis with Risk Mitigation Plan'));
  const imported = parseMonthlyRiskCsv(exportedCsv, INITIAL_STOCK_SKUS, {});
  assert.equal(imported.errors.length, 0);
  assert.equal(imported.updatedCount, INITIAL_STOCK_SKUS.length);
  assert.equal(imported.nextOverrides[firstSku.id].minMosMonths, 4);
  assert.equal(imported.nextOverrides[firstSku.id].mitigationStatus, 'In Progress');
});

test('Repeated SKU or order rows in CSV imports deduplicate previewRows keys and preserve unique SKU IDs', () => {
  // 1. Repeated rows in the same Weekly Stock CSV (both updating existing and adding new)
  const duplicateStockCsv = [
    'S/N,Product,Unit,Adama,Addis Ababa,Bahir Dar,Dessie,Dire Dawa,Hawassa,Jimma,CWH,Total',
    '1,Choice,Cycle,"10,000",-,-,-,-,-,-,-,"10,000"',
    '2,I-Plan,Cycle,"5,000",-,-,-,-,-,-,-,"5,000"',
    '3,Choice,Cycle,"12,000",-,-,-,-,-,-,-,"12,000"',
    '4,New Custom Product,EA,"100",-,-,-,-,-,-,-,"100"',
    '5,New Custom Product,EA,"250",-,-,-,-,-,-,-,"250"',
  ].join('\n');

  const stockRes = parseWeeklyStockCsv(duplicateStockCsv, INITIAL_STOCK_SKUS);
  assert.equal(stockRes.errors.length, 0);
  assert.equal(stockRes.updatedCount, 2);
  assert.equal(stockRes.addedCount, 1);
  assert.equal(stockRes.previewRows.length, 3);

  const previewKeys = stockRes.previewRows.map((r) => `${r.action}-${r.key}`);
  assert.equal(new Set(previewKeys).size, previewKeys.length);

  const skuIds = stockRes.nextSkus.map((s) => s.id);
  assert.equal(new Set(skuIds).size, skuIds.length);
  assert.equal(
    stockRes.nextSkus
      .find((s) => s.id === 'choice-oc-pills')
      ?.regions.find((r) => r.branch === 'Adama')?.sohUnits,
    12000
  );
  assert.equal(
    stockRes.nextSkus.find((s) => s.id === 'new-custom-product')?.nationalSohUnits,
    250
  );

  // 2. Misaligned existing SKU names/shortNames do not cause duplicate preview keys or ID collisions on full DKT CSV import
  const misalignedSkus = INITIAL_STOCK_SKUS.map((s) => {
    if (s.id === 'lemlem-ors') {
      return { ...s, name: 'Hiwot Trust condom', shortName: 'CHOICE Pills' };
    }
    if (s.id === 'i-plan') {
      return { ...s, shortName: 'SAFE-T-KIT' };
    }
    return s;
  });

  const csvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/Weekly_stock_status_14_12_2026_cb6b15ad.csv'
  );
  const realCsv = fs.readFileSync(csvPath, 'utf-8');
  const misalignedRes = parseWeeklyStockCsv(realCsv, misalignedSkus);
  assert.equal(misalignedRes.errors.length, 0);
  const misalignedPreviewKeys = misalignedRes.previewRows.map((r) => `${r.action}-${r.key}`);
  assert.equal(new Set(misalignedPreviewKeys).size, misalignedPreviewKeys.length);
  const misalignedSkuIds = misalignedRes.nextSkus.map((s) => s.id);
  assert.equal(new Set(misalignedSkuIds).size, misalignedSkuIds.length);

  // 3. Repeated order rows in Pipeline CSV deduplicate previewRows keys and counts
  const duplicatePipelineCsv = [
    'S/N,Order Code,Product,Unit,Quantity,Stage,Current Status,EDD',
    '1,ORD-01,Choice,Cycle,"1,500,000",To Jacros,Arriving to Jacros,22-Nov-26',
    '2,ORD-01,Choice,Cycle,"1,650,000",Received,Received at Jacros,24-Nov-26',
    '3,ORD-99,New Item,EA,"50,000",PO Issued,PO Issued,10-Mar-27',
    '4,ORD-99,New Item,EA,"60,000",In Transit,Shipped,12-Mar-27',
  ].join('\n');

  const pipeRes = parsePipelineShipmentsCsv(
    duplicatePipelineCsv,
    INITIAL_PROCUREMENT_ORDERS,
    INITIAL_STOCK_SKUS
  );
  assert.equal(pipeRes.errors.length, 0);
  assert.equal(pipeRes.updatedCount, 1);
  assert.equal(pipeRes.addedCount, 1);
  assert.equal(pipeRes.previewRows.length, 2);
  const pipePreviewKeys = pipeRes.previewRows.map((r) => `${r.action}-${r.key}`);
  assert.equal(new Set(pipePreviewKeys).size, pipePreviewKeys.length);
  assert.equal(pipeRes.nextOrders.find((o) => o.orderCode === 'ORD-99')?.quantityUnits, 60000);
});

test('Monthly Stock & Risk CSV export/import aligns with standard inventory schema, supports new SKUs, and accepts Weekly Stock CSVs', () => {
  // 1. Exported Monthly Risk CSV uses standard inventory headers and can be imported into Weekly Stock too
  const rows = buildMonthlyRiskRows(INITIAL_STOCK_SKUS, {
    'choice-oc-pills': {
      minMosMonths: 5,
      movementHistoryNote: 'Adjusted 5m safety stock',
      mitigationAction: 'Expedite Jacros delivery',
      mitigationOwner: 'Procurement Team',
      mitigationStatus: 'In Progress',
    },
  });
  const exported = exportMonthlyRiskCsv(rows);
  assert.ok(
    exported.includes(
      'S/N,SKU ID,Product,Short Name,ABC Class,Unit,Linked Order Code,National SOH,Monthly AMC,Pipeline Units'
    )
  );

  // Weekly Stock parser accepts the exported Monthly Risk CSV directly
  const crossStockImport = parseWeeklyStockCsv(exported, []);
  assert.equal(crossStockImport.errors.length, 0);
  assert.equal(crossStockImport.addedCount, INITIAL_STOCK_SKUS.length);
  assert.equal(
    crossStockImport.nextSkus.find((s) => s.id === 'choice-oc-pills')?.nationalSohUnits,
    694030
  );

  // 2. Monthly Risk parser updates existing SOH/AMC/MinMOS AND adds new SKUs with risk overrides
  const standardAndRiskCsv = [
    'SKU ID,Product,Short Name,ABC Class,Unit,National SOH,Monthly AMC,Pipeline Units,Min MOS (Safety),Risk Mitigation Plan,Mitigation Owner,Mitigation Status',
    'choice-oc-pills,CHOICE Oc Pills,CHOICE Pills,A,Cycles,"2,500,000","373,134",0,5,Buffer restored above 5m safety stock,Inventory Team,Mitigated',
    'new-injectable,New Injectable Pro,New Inj,A,Vials,"30,000","10,000","50,000",6,Expedite incoming Q2 PO,Procurement,In Progress',
  ].join('\n');

  const res = parseMonthlyRiskCsv(standardAndRiskCsv, INITIAL_STOCK_SKUS, {});
  assert.equal(res.errors.length, 0);
  assert.equal(res.updatedCount, 1);
  assert.equal(res.addedCount, 1);
  assert.equal(res.nextSkus.length, INITIAL_STOCK_SKUS.length + 1);
  assert.equal(res.previewRows.length, 2);

  const updatedChoice = res.nextSkus.find((s) => s.id === 'choice-oc-pills')!;
  assert.equal(updatedChoice.nationalSohUnits, 2500000);
  assert.equal(res.nextOverrides['choice-oc-pills'].minMosMonths, 5);
  assert.equal(res.nextOverrides['choice-oc-pills'].mitigationStatus, 'Mitigated');

  const addedSku = res.nextSkus.find((s) => s.id === 'new-injectable')!;
  assert.ok(addedSku);
  assert.equal(addedSku.nationalSohUnits, 30000);
  assert.equal(addedSku.amcUnits, 10000);
  assert.equal(addedSku.pipelineUnits, 50000);
  assert.equal(res.nextOverrides['new-injectable'].minMosMonths, 6);
  assert.equal(res.nextOverrides['new-injectable'].mitigationStatus, 'In Progress');

  // 3. Monthly Risk parser also imports standard DKT Weekly Stock CSV directly
  const weeklyCsvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/Weekly_stock_status_14_12_2026_cb6b15ad.csv'
  );
  const weeklyCsv = fs.readFileSync(weeklyCsvPath, 'utf-8');
  const weeklyIntoMonthly = parseMonthlyRiskCsv(weeklyCsv, [], {});
  assert.equal(weeklyIntoMonthly.errors.length, 0);
  assert.equal(weeklyIntoMonthly.addedCount, 14);
  assert.equal(weeklyIntoMonthly.nextSkus.length, 14);
  assert.equal(weeklyIntoMonthly.previewRows.length, 14);

  // 4. Template export on empty state generates valid standard inventory + monthly risk template
  const emptyTemplate = exportMonthlyRiskTemplateCsv([], {});
  assert.ok(emptyTemplate.includes('SKU ID,Product,Short Name,ABC Class,Unit'));
  assert.ok(emptyTemplate.includes('CHOICE Oc Pills'));
});

test('National Stock Status & Pipeline Monitoring Tool parses monthly_stock_d6c09c94.csv and verifies exact AD AMC & DOS formulas', () => {
  const csvPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/monthly_stock_d6c09c94.csv'
  );
  const rawCsv = fs.readFileSync(csvPath, 'utf-8');
  const parsed = parseNationalMonitoringCsv(rawCsv, []);

  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.rows.length, 13);
  assert.equal(INITIAL_NATIONAL_MONITORING_ROWS.length, 13);

  // Verify hub sums & exact AD AMC = ((SUM(O:W)) / (155 - AA)) * 22 across representative items
  const choice = parsed.rows.find((r) => r.itemName === 'CHOICE Oc Pills')!;
  assert.ok(choice);
  assert.equal(choice.nationalStock, 1737846);
  assert.equal(choice.adAmc, 471414);
  assert.equal(choice.supplier, 'Senador');
  assert.equal(choice.riskStatus, 'LOW RISK');
  assert.equal(choice.totalMos, 8.51);

  const melaOne = parsed.rows.find((r) => r.itemName === 'Mela -One')!;
  assert.ok(melaOne);
  assert.equal(melaOne.dosDays, 60);
  assert.equal(melaOne.adAmc, 917988);
  assert.equal(computeAdAmc(melaOne.monthlySales, 60), 917988);
  assert.equal(melaOne.pipelineQuantity, 3900000);
  assert.equal(melaOne.riskStatus, 'LOW RISK');

  const safeKit = parsed.rows.find((r) => r.itemName === 'SAFE- T-KIT')!;
  assert.ok(safeKit);
  assert.equal(safeKit.dosDays, 60);
  assert.equal(safeKit.adAmc, 72881);
  assert.equal(safeKit.riskStatus, 'LOW RISK');

  const implanon = parsed.rows.find((r) => r.itemName === 'IMPLANON NXT')!;
  assert.ok(implanon);
  assert.equal(implanon.nationalStock, 474);
  assert.equal(implanon.riskStatus, 'HIGH RISK');

  const sensation = parsed.rows.find((r) => r.itemName.includes('SENSATION'))!;
  assert.ok(sensation);
  assert.equal(sensation.itemName, 'SENSATION "Ribbed" Condoms 3pack');
  assert.equal(sensation.adAmc, 846633);
  assert.equal(sensation.riskStatus, 'MEDIUM RISK');

  // Verify Projected Out-of-Stock Date calculation
  assert.equal(computeProjectedOutOfStockDate(0, 1000, 1000), 'Stockout Now');
  assert.notEqual(computeProjectedOutOfStockDate(choice.nationalStock, choice.adAmc, choice.averageSales), 'No Demand');

  // Verify CSV export -> re-import round-trip
  const exported = exportNationalMonitoringCsv(parsed.rows);
  const roundTrip = parseNationalMonitoringCsv(exported, []);
  assert.equal(roundTrip.errors.length, 0);
  assert.equal(roundTrip.rows.length, 13);
  assert.equal(roundTrip.rows[8].dosDays, 60);
  assert.equal(roundTrip.rows[8].adAmc, 917988);

  // Verify multi-sort, filters, and SKU/Order synchronization
  const highRiskFiltered = filterNationalMonitoringRows(parsed.rows, {
    ...DEFAULT_MONITORING_FILTERS,
    riskStatus: 'HIGH RISK',
  });
  assert.equal(highRiskFiltered.length, 1);
  assert.equal(highRiskFiltered[0].itemName, 'IMPLANON NXT');

  const sortedByTotalMos = sortNationalMonitoringRows(parsed.rows, [
    { key: 'totalMos', direction: 'asc' },
  ]);
  assert.equal(sortedByTotalMos[0].itemName, 'IMPLANON NXT');

  const synced = deriveSkusAndOrdersFromMonitoring(parsed.rows);
  assert.equal(synced.skus.length, 13);
  assert.equal(synced.orders.length, 4);
});

test('Procurement lead time, dynamic 2027 SLA target scoring, monthly OTD cadence, and monthly spend variance work cleanly', () => {
  // 1. PR Requested Date -> DKT Central WH Received Date lead time calculation & CSV round-trip
  assert.equal(computeProcurementLeadTimeDays('2026-10-01', '2026-11-15'), 45);
  assert.equal(computeProcurementLeadTimeDays('2026-11-15', '2026-10-01'), 0);
  assert.equal(computeProcurementLeadTimeDays('', '2026-11-15'), null);

  const sampleRow = recomputeMonitoringRow({
    ...INITIAL_NATIONAL_MONITORING_ROWS[0],
    prRequestedDate: '2026-09-01',
    centralWhReceivedDate: '2026-11-10',
  });
  assert.equal(sampleRow.procurementLeadTimeDays, 70);

  const exportedWithDates = exportNationalMonitoringCsv([sampleRow]);
  assert.ok(exportedWithDates.includes('PR Requested Date'));
  assert.ok(exportedWithDates.includes('DKT Central WH Received Date'));
  const parsedWithDates = parseNationalMonitoringCsv(exportedWithDates, []);
  assert.equal(parsedWithDates.errors.length, 0);
  assert.equal(parsedWithDates.rows[0].prRequestedDate, '2026-09-01');
  assert.equal(parsedWithDates.rows[0].centralWhReceivedDate, '2026-11-10');
  assert.equal(parsedWithDates.rows[0].procurementLeadTimeDays, 70);

  // 2. Dynamic edited 2027 SLA target scoring for K1-K20
  const k2Edited = computeKpiAchievementAndStatus('K2', '80%', '≥80%');
  assert.equal(k2Edited.achievementPct, 100);
  assert.equal(k2Edited.status, 'On Track');

  const k4Edited = computeKpiAchievementAndStatus('K4', '75 Days', '≤75 Days');
  assert.equal(k4Edited.achievementPct, 100);
  assert.equal(k4Edited.status, 'On Track');

  // 3. K3 On-Time Delivery monthly frequency
  const k3 = NOV_2026_PDF_KPIS.find((k) => k.code === 'K3')!;
  assert.equal(k3.frequency, 'Monthly');

  // 4. Monthly spend variance calculation
  const spendSummary = summarizeMonthlySpend(
    [
      {
        month: 'Oct 2026',
        procurementSpendUsd: 300000,
        operationalSpendUsd: 50000,
        budgetCapUsd: 400000,
        sourceRef: 'SAP B1',
      },
      {
        month: 'Nov 2026',
        procurementSpendUsd: 360000,
        operationalSpendUsd: 60000,
        budgetCapUsd: 400000,
        sourceRef: 'SAP B1',
      },
    ],
    INITIAL_PROCUREMENT_ORDERS
  );
  assert.equal(spendSummary.rows[0].varianceUsd, 50000);
  assert.equal(spendSummary.rows[1].varianceUsd, -20000);
  assert.equal(spendSummary.totalCombinedUsd, 770000);
  assert.equal(spendSummary.totalBudgetCapUsd, 800000);
  assert.equal(spendSummary.budgetUtilizationPct, 96.3);
});

test('Automatic K1 A-Item Stock-out Days calculates DOS > 0d, 3 A-Item >=6m rule, and meets target in Days', () => {
  // 1. Live calculation on attached monthly_stock_d6c09c94.csv (Mela -One 60d + SAFE- T-KIT 60d = 120 Days)
  const autoFromAttached = computeAItemStockoutSummary(INITIAL_NATIONAL_MONITORING_ROWS);
  assert.equal(autoFromAttached.dosPositiveItemCount, 2);
  assert.equal(autoFromAttached.dosPositiveTotalDays, 120);
  assert.equal(autoFromAttached.formattedDaysActual, '120 Days');

  const eval120 = computeKpiAchievementAndStatus('K1', autoFromAttached.formattedDaysActual, '0 Days');
  assert.equal(eval120.actualNumeric, 120);
  assert.equal(eval120.status, 'At Risk');

  // 2. When DOS > 0d is cleared across National Stock & Pipeline, K1 automatically meets 0 Days target
  const clearedRows = INITIAL_NATIONAL_MONITORING_ROWS.map((r) => ({ ...r, dosDays: 0 }));
  const clearedAuto = computeAItemStockoutSummary(clearedRows);
  assert.equal(clearedAuto.dosPositiveTotalDays, 0);
  assert.equal(clearedAuto.formattedDaysActual, '0 Days');
  const evalZero = computeKpiAchievementAndStatus('K1', clearedAuto.formattedDaysActual, '0 Days');
  assert.equal(evalZero.achievementPct, 100);
  assert.equal(evalZero.status, 'On Track');

  // 3. 3 A-Item 6-month rule (>=6m = 1, <6m = 0 -> (1 + 1 + 0) / 3 * 100 = 66.7%)
  const twoOfThreeRows = INITIAL_NATIONAL_MONITORING_ROWS.map((r) => {
    if (r.itemName.toLowerCase().includes('mela')) {
      return {
        ...r,
        dosDays: 0,
        hubs: { ...r.hubs, centerSoh: r.averageSales * 7 }, // push EC above 6 months
      };
    }
    return r;
  });
  const twoOfThreeSummary = computeAItemStockoutSummary(twoOfThreeRows);
  assert.equal(twoOfThreeSummary.sixMonthScoreSum, 2);
  assert.equal(twoOfThreeSummary.sixMonthReadinessPct, 66.7);
  assert.equal(twoOfThreeSummary.formulaExpression, '(1 + 1 + 0) / 3 × 100 = 66.7%');

  // 4. Custom Days target (e.g. <= 10 Days)
  const customDaysTarget = computeKpiAchievementAndStatus('K1', '8 Days', '≤10 Days');
  assert.equal(customDaysTarget.achievementPct, 100);
  assert.equal(customDaysTarget.status, 'On Track');
});








