import { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckSquare,
  ExternalLink,
  FileSpreadsheet,
  LayoutGrid,
  Pencil,
  Plus,
  Radio,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Square,
  Table2,
} from 'lucide-react';
import type {
  DemandMonthPoint,
  InventorySheetId,
  MonthlyRiskOverride,
  PipelineMilestone,
  ProcurementOrder,
  RoutineTaskRecord,
  SortCriterion,
  StockSku,
  WorkspaceActivityEntry,
} from '../types/dashboard';
import { MonthlyRiskMitigationSheet } from './MonthlyRiskMitigationSheet';
import { InventoryUserGuideSheet } from './InventoryUserGuideSheet';
import {
  CRITICAL_MOS_THRESHOLD,
  SHIPMENT_STAGES,
  computeStockoutMetrics,
  getSkuStockoutStats,
} from '../utils/analytics';
import { STANDARD_HUB_BRANCHES } from '../utils/inventoryDataIo';
import { StockMosChart } from './charts/StockMosChart';
import { DemandCalendarChart } from './charts/DemandCalendarChart';
import { StatusText } from './StatusText';
import type { ImportExportTab } from './InventoryImportExportModal';
import { ActiveSortBar, SortableHeaderCell } from './TableSortControls';
import {
  DEFAULT_ORDER_FILTERS,
  DEFAULT_STOCK_FILTERS,
  filterProcurementOrders,
  filterStockSkus,
  sortProcurementOrders,
  sortStockSkus,
  toggleMultiSortCriterion,
  type MosBandFilter,
  type OrderFilterState,
  type OrderPresetFilter,
  type OrderSortKey,
  type StockFilterState,
  type StockSortKey,
} from '../utils/tableFilters';

interface InventoryPipelineViewProps {
  skus: StockSku[];
  orders: ProcurementOrder[];
  demandSeries: DemandMonthPoint[];
  milestones: PipelineMilestone[];
  k1StockoutActual?: string;
  onSelectSku: (skuId: string) => void;
  onResetSimulation: () => void;
  hasLiveEdits: boolean;
  importStatusLabel?: string | null;
  onOpenImportExport: (tab?: ImportExportTab) => void;
  onOpenStockEditor: (skuId: string | null) => void;
  onOpenOrderEditor: (orderCode: string | null) => void;
  canEditStock?: boolean;
  canEditPipeline?: boolean;
  hideOperationsKpis?: boolean;
  roleScopeLabel?: string;
  departmentTasks?: RoutineTaskRecord[];
  canEditDepartmentTasks?: boolean;
  onToggleTask?: (taskId: string) => void;
  recentActivity?: WorkspaceActivityEntry[];
  sseConnected?: boolean;
  activeSheet?: InventorySheetId;
  onChangeSheet?: (sheet: InventorySheetId) => void;
  monthlyRiskOverrides?: Record<string, MonthlyRiskOverride>;
  onSaveMonthlyRiskOverride?: (skuId: string, override: MonthlyRiskOverride) => void;
}

const STOCK_SORT_LABELS: Record<StockSortKey, string> = {
  name: 'Product',
  abcClass: 'Class',
  unitLabel: 'Unit',
  nationalSohUnits: 'National SOH',
  amcUnits: 'Monthly AMC',
  nationalMos: 'National MOS',
  totalMos: 'Total MOS',
  stockoutRatePct: 'Hub Stockout %',
  expiryAlertsCount: 'Expiry Alerts',
  riskLevel: 'Risk Status',
};

const ORDER_SORT_LABELS: Record<OrderSortKey, string> = {
  orderCode: 'Order Code',
  skuName: 'Product',
  quantityUnits: 'Quantity',
  riskTag: 'Risk Tag',
  origin: 'Origin',
  stageIndex: 'Stage',
  edd: 'EDD',
  mosDelta: 'MOS Lift',
  estimatedValueUsd: 'Value (USD)',
};

export function InventoryPipelineView({
  skus,
  orders,
  demandSeries,
  milestones,
  k1StockoutActual = 'Pending',
  onSelectSku,
  onResetSimulation,
  hasLiveEdits,
  importStatusLabel,
  onOpenImportExport,
  onOpenStockEditor,
  onOpenOrderEditor,
  canEditStock = true,
  canEditPipeline = true,
  hideOperationsKpis = false,
  roleScopeLabel,
  departmentTasks = [],
  canEditDepartmentTasks = false,
  onToggleTask,
  recentActivity = [],
  sseConnected = false,
  activeSheet: controlledSheet,
  onChangeSheet,
  monthlyRiskOverrides = {},
  onSaveMonthlyRiskOverride,
}: InventoryPipelineViewProps) {
  const [internalSheet, setInternalSheet] = useState<InventorySheetId>('weekly');
  const activeSheet = controlledSheet ?? internalSheet;
  const setActiveSheet = (next: InventorySheetId) => {
    setInternalSheet(next);
    onChangeSheet?.(next);
  };
  const [inspectedItemId, setInspectedItemId] = useState<string>(skus[0]?.id ?? '');

  // Weekly Stock Status Filters & Multi-Column Sort
  const [stockFilters, setStockFilters] = useState<StockFilterState>(DEFAULT_STOCK_FILTERS);
  const [stockAdvOpen, setStockAdvOpen] = useState(false);
  const [stockMultiSort, setStockMultiSort] = useState(false);
  const [stockSortCriteria, setStockSortCriteria] = useState<SortCriterion<StockSortKey>[]>([
    { key: 'nationalMos', direction: 'asc' },
    { key: 'stockoutRatePct', direction: 'desc' },
  ]);

  // Pipeline Shipments Filters & Multi-Column Sort
  const [orderFilters, setOrderFilters] = useState<OrderFilterState>(DEFAULT_ORDER_FILTERS);
  const [orderAdvOpen, setOrderAdvOpen] = useState(false);
  const [orderMultiSort, setOrderMultiSort] = useState(false);
  const [orderSortCriteria, setOrderSortCriteria] = useState<SortCriterion<OrderSortKey>[]>([
    { key: 'riskTag', direction: 'asc' },
    { key: 'stageIndex', direction: 'desc' },
  ]);
  const [orderViewMode, setOrderViewMode] = useState<'table' | 'cards'>('table');

  const highRiskSkus = useMemo(
    () => skus.filter((s) => s.nationalMos < CRITICAL_MOS_THRESHOLD),
    [skus]
  );

  const totalExpiryAlerts = useMemo(
    () => skus.reduce((acc, s) => acc + s.expiryAlertsCount, 0),
    [skus]
  );

  const stockoutMetrics = useMemo(() => computeStockoutMetrics(skus), [skus]);

  const filteredAndSortedSkus = useMemo(() => {
    const filtered = filterStockSkus(skus, stockFilters);
    return sortStockSkus(filtered, stockSortCriteria);
  }, [skus, stockFilters, stockSortCriteria]);

  const inspectedSku = useMemo(
    () =>
      skus.find((s) => s.id === inspectedItemId) ??
      filteredAndSortedSkus[0] ??
      skus[0] ??
      null,
    [skus, filteredAndSortedSkus, inspectedItemId]
  );

  const inspectedStats = useMemo(
    () => (inspectedSku ? getSkuStockoutStats(inspectedSku) : null),
    [inspectedSku]
  );

  const pipelineBudgetSummary = useMemo(() => {
    const totalUsd = orders.reduce((acc, o) => acc + (o.estimatedValueUsd ?? 0), 0);
    const deliveredUsd = orders
      .filter((o) => o.stageIndex === 5)
      .reduce((acc, o) => acc + (o.estimatedValueUsd ?? 0), 0);
    const deliveredPct = totalUsd > 0 ? Math.round((deliveredUsd / totalUsd) * 100) : 0;
    const nextOrder = orders.find((o) => o.stageIndex < 5);
    return {
      totalUsd,
      deliveredUsd,
      deliveredPct,
      nextEdd: nextOrder?.edd ?? 'None scheduled',
    };
  }, [orders]);

  const filteredAndSortedOrders = useMemo(() => {
    const filtered = filterProcurementOrders(orders, orderFilters);
    return sortProcurementOrders(filtered, orderSortCriteria);
  }, [orders, orderFilters, orderSortCriteria]);

  const stockAdvancedCount = useMemo(() => {
    let count = 0;
    if (stockFilters.abcClass !== 'ALL') count += 1;
    if (stockFilters.mosBand !== 'ALL') count += 1;
    if (stockFilters.hubStockout !== 'ALL') count += 1;
    return count;
  }, [stockFilters]);

  const orderAdvancedCount = useMemo(() => {
    let count = 0;
    if (orderFilters.riskTag !== 'ALL') count += 1;
    if (orderFilters.stageIndex !== 'ALL') count += 1;
    return count;
  }, [orderFilters]);

  return (
    <div className="space-y-6">
      {/* Sub-sheet navigation bar synced with Weekly Stock & Pipeline sidebar */}
      <div
        role="tablist"
        aria-label="Weekly Stock & Pipeline Workbook Sheets"
        className="bg-white border border-slate-200 rounded-lg p-1.5 flex flex-wrap items-center gap-1.5"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeSheet === 'weekly'}
          onClick={() => setActiveSheet('weekly')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            activeSheet === 'weekly'
              ? 'bg-[#0E4D6B] text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Table2 className="w-3.5 h-3.5" />
          <span>Weekly Stock &amp; Pipeline</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSheet === 'monthly_risk'}
          onClick={() => setActiveSheet('monthly_risk')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            activeSheet === 'monthly_risk'
              ? 'bg-[#0E4D6B] text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>Monthly Stock Status &amp; Risk</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeSheet === 'user_guide'}
          onClick={() => setActiveSheet('user_guide')}
          className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
            activeSheet === 'user_guide'
              ? 'bg-[#0E4D6B] text-white'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>User Guide (Read Me)</span>
        </button>
      </div>

      {activeSheet === 'monthly_risk' ? (
        <MonthlyRiskMitigationSheet
          skus={skus}
          monthlyRiskOverrides={monthlyRiskOverrides}
          canEdit={canEditStock || canEditPipeline}
          onSaveOverride={(skuId, ov) => onSaveMonthlyRiskOverride?.(skuId, ov)}
          onOpenStockEditor={onOpenStockEditor}
          onOpenImportExport={() => onOpenImportExport('monthly_risk')}
          onSwitchSheet={setActiveSheet}
        />
      ) : activeSheet === 'user_guide' ? (
        <InventoryUserGuideSheet onSwitchSheet={setActiveSheet} />
      ) : (
        <>
          {/* Top 4-Column Real-Time Inventory Health Strip */}
          <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Weekly Stock Status &amp; Pipeline Shipment Status
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              National Stock Status (DKT Central Warehouse + 8 Regional Branches incl. Dessie) · Policy Band: 5–12 Months MOS
              {roleScopeLabel ? ` · ${roleScopeLabel}` : ''}
              {importStatusLabel ? ` · Active Update: ${importStatusLabel}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {(canEditStock || canEditPipeline) && (
              <button
                type="button"
                onClick={() => onOpenImportExport(canEditStock ? 'stock' : 'pipeline')}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#0E4D6B]" />
                Import / Export CSV
              </button>
            )}
            {canEditStock && (
              <button
                type="button"
                onClick={() => onOpenStockEditor(null)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add / Update Stock
              </button>
            )}
            {hasLiveEdits && (canEditStock || canEditPipeline) && (
              <button
                type="button"
                onClick={onResetSimulation}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear Inventory Data
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">
              Regional Stockout Rate{skus.length > 0 && inspectedSku ? ` (${inspectedSku.regions.length} Hubs)` : ''}
            </p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#B91C1C] mt-1">
              {skus.length > 0 ? `${stockoutMetrics.regionalStockoutRatePct.toFixed(1)}%` : '0.0%'}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {stockoutMetrics.stockedOutSlots} / {stockoutMetrics.totalBranchSlots} hub-SKU slots at 0 SOH · {stockoutMetrics.skusWithStockoutCount}/{skus.length} items affected
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">High Risk SKUs (&lt;2.0 mo MOS)</p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#B91C1C] mt-1">
              {highRiskSkus.length} / {skus.length}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {hideOperationsKpis ? (
                <>Policy band 5–12 mo · {totalExpiryAlerts} expiry alerts</>
              ) : (
                <>
                  A-Item Stock-out Days (K1): <strong className="text-slate-900">{k1StockoutActual}</strong> · {totalExpiryAlerts} expiry alerts
                </>
              )}
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Active Pipeline Shipments</p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#0E4D6B] mt-1">
              {orders.filter((o) => o.stageIndex < 5).length} / {orders.length}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              {orders.filter((o) => o.stageIndex === 3 || o.stageIndex === 4).length} at Djibouti Port / DKT Central Warehouse
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Tracked Pipeline Value Delivered</p>
            <p className="font-mono tabular-nums text-3xl font-bold text-slate-900 mt-1">
              {orders.length > 0 ? `${pipelineBudgetSummary.deliveredPct}%` : 'Pending'}
            </p>
            <p className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
              {orders.length > 0
                ? `$${(pipelineBudgetSummary.deliveredUsd / 1_000_000).toFixed(2)}M of $${(pipelineBudgetSummary.totalUsd / 1_000_000).toFixed(2)}M · Next: ${pipelineBudgetSummary.nextEdd}`
                : 'Import or add procurement shipments'}
            </p>
          </div>
        </div>
      </section>

      {/* Weekly Stock Status Sortable Table & Advanced Filters */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Weekly Stock Status Table &amp; 9-Hub Stockout Inspector
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Showing {filteredAndSortedSkus.length} of {skus.length} items · Click any row to inspect 9-hub balances (CWH + 8 regions incl. Dessie)
            </p>
          </div>
          <span className="font-mono text-xs text-slate-600 whitespace-nowrap">
            Portfolio Stockout Rate: <strong className="text-[#B91C1C]">{stockoutMetrics.skuStockoutRatePct.toFixed(0)}%</strong> of items have ≥1 stocked-out hub
          </span>
        </div>

        {skus.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              Clean Inventory Ledger — Ready for Verified Weekly Stock Entry
            </p>
            <p className="text-xs text-slate-500 max-w-lg mx-auto">
              Import the weekly stock CSV across all hubs (DKT Central Warehouse, Addis Ababa, Adama, Dire Dawa, Hawassa, Bahir Dar, Mekelle, Jimma, and Dessie) or add stock items directly.
            </p>
            {canEditStock && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenImportExport('stock')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#0E4D6B]" />
                  Import Weekly Stock CSV
                </button>
                <button
                  type="button"
                  onClick={() => onOpenStockEditor(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Verified Stock Item
                </button>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Search & Filters for Weekly Stock */}
            <div className="flex flex-col xl:flex-row gap-3 items-stretch xl:items-center justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="stock-table-search" className="sr-only">
                  Search stock items by product, unit, order code, batch, or hub
                </label>
                <input
                  id="stock-table-search"
                  type="search"
                  value={stockFilters.search}
                  onChange={(e) =>
                    setStockFilters((prev) => ({ ...prev, search: e.target.value }))
                  }
                  placeholder="Search product, unit, batch, order code, or hub (e.g. Dessie)..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0E4D6B]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter stock by risk level"
                  value={stockFilters.riskLevel}
                  onChange={(e) =>
                    setStockFilters((prev) => ({
                      ...prev,
                      riskLevel: e.target.value as StockFilterState['riskLevel'],
                    }))
                  }
                  className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                >
                  <option value="ALL">All Risk Levels</option>
                  <option value="High Risk">High Risk (&lt;2m)</option>
                  <option value="Watch">Watch (2–5m)</option>
                  <option value="Low Risk">Low Risk (5–12m)</option>
                  <option value="Overstock">Overstock (&gt;12m)</option>
                </select>

                <button
                  type="button"
                  onClick={() => setStockAdvOpen((prev) => !prev)}
                  aria-expanded={stockAdvOpen}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border whitespace-nowrap cursor-pointer ${
                    stockAdvOpen || stockAdvancedCount > 0
                      ? 'border-[#0E4D6B] bg-[#0E4D6B]/10 text-[#0E4D6B]'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>
                    Advanced Filters{stockAdvancedCount > 0 ? ` (${stockAdvancedCount})` : ''}
                  </span>
                </button>
              </div>
            </div>

            {stockAdvOpen && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    ABC Class
                  </label>
                  <select
                    aria-label="Filter stock by ABC class"
                    value={stockFilters.abcClass}
                    onChange={(e) =>
                      setStockFilters((prev) => ({
                        ...prev,
                        abcClass: e.target.value as StockFilterState['abcClass'],
                      }))
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white"
                  >
                    <option value="ALL">All Classes (A/B/C)</option>
                    <option value="A">Class A (Priority)</option>
                    <option value="B">Class B</option>
                    <option value="C">Class C</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Months of Stock (MOS) Band
                  </label>
                  <select
                    aria-label="Filter stock by MOS band"
                    value={stockFilters.mosBand}
                    onChange={(e) =>
                      setStockFilters((prev) => ({
                        ...prev,
                        mosBand: e.target.value as MosBandFilter,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white"
                  >
                    <option value="ALL">All MOS Bands</option>
                    <option value="CRITICAL">&lt; 2.0m (Critical)</option>
                    <option value="BELOW_MIN">2.0 – 4.99m (Below Min)</option>
                    <option value="HEALTHY">5.0 – 12.0m (Policy Healthy)</option>
                    <option value="OVERSTOCK">&gt; 12.0m (Overstock)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Hub Stockout / Expiry Filter
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      aria-label="Filter stock by hub stockout status"
                      value={stockFilters.hubStockout}
                      onChange={(e) =>
                        setStockFilters((prev) => ({
                          ...prev,
                          hubStockout: e.target.value,
                        }))
                      }
                      className="flex-1 min-w-0 px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white"
                    >
                      <option value="ALL">All Hub States</option>
                      <option value="HAS_STOCKOUT">Any Hub Stockout (0 SOH)</option>
                      <option value="ZERO_STOCKOUT">Full Coverage (0 Stockouts)</option>
                      <option value="HAS_EXPIRY">Has Expiry Alerts</option>
                      {STANDARD_HUB_BRANCHES.map((branch) => (
                        <option key={branch} value={`BRANCH:${branch}`}>
                          0 SOH at {branch === 'DKT Central Warehouse' ? 'CWH (DKT Central WH)' : branch}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setStockFilters(DEFAULT_STOCK_FILTERS)}
                      className="px-2.5 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-sm cursor-pointer shrink-0"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </div>
            )}

            <ActiveSortBar
              criteria={stockSortCriteria}
              labels={STOCK_SORT_LABELS}
              multiSortEnabled={stockMultiSort}
              onToggleMultiSort={() => setStockMultiSort((prev) => !prev)}
              onFlipDirection={(key) =>
                setStockSortCriteria((prev) =>
                  prev.map((c) =>
                    c.key === key
                      ? { ...c, direction: c.direction === 'asc' ? 'desc' : 'asc' }
                      : c
                  )
                )
              }
              onRemoveCriterion={(key) =>
                setStockSortCriteria((prev) => prev.filter((c) => c.key !== key))
              }
              onResetSort={() =>
                setStockSortCriteria([
                  { key: 'nationalMos', direction: 'asc' },
                  { key: 'stockoutRatePct', direction: 'desc' },
                ])
              }
            />

            {/* Multi-Column Sortable Weekly Stock Status Table */}
            <div className="border border-slate-200 rounded-md overflow-x-auto">
              {filteredAndSortedSkus.length === 0 ? (
                <div className="py-10 text-center space-y-2.5">
                  <p className="text-sm font-medium text-slate-700">
                    No weekly stock items match your search or filter selection.
                  </p>
                  <button
                    type="button"
                    onClick={() => setStockFilters(DEFAULT_STOCK_FILTERS)}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#0E4D6B] rounded-md hover:bg-[#0A3A52] cursor-pointer"
                  >
                    Clear Stock Filters
                  </button>
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <SortableHeaderCell
                        label="Product"
                        sortKey="name"
                        criteria={stockSortCriteria}
                        onSort={(key, add) =>
                          setStockSortCriteria((prev) =>
                            toggleMultiSortCriterion(prev, key, add)
                          )
                        }
                        multiSortEnabled={stockMultiSort}
                        className="min-w-[180px]"
                      />
                      <SortableHeaderCell
                        label="Class"
                        sortKey="abcClass"
                        criteria={stockSortCriteria}
                        onSort={(key, add) =>
                          setStockSortCriteria((prev) =>
                            toggleMultiSortCriterion(prev, key, add)
                          )
                        }
                        multiSortEnabled={stockMultiSort}
                      />
                      <SortableHeaderCell
                        label="Unit"
                        sortKey="unitLabel"
                        criteria={stockSortCriteria}
                        onSort={(key, add) =>
                          setStockSortCriteria((prev) =>
                            toggleMultiSortCriterion(prev, key, add)
                          )
                        }
                        multiSortEnabled={stockMultiSort}
                      />
                      <SortableHeaderCell
                        label="National SOH"
                        sortKey="nationalSohUnits"
                        criteria={stockSortCriteria}
                        onSort={(key, add) =>
                          setStockSortCriteria((prev) =>
                            toggleMultiSortCriterion(prev, key, add)
                          )
                        }
                        multiSortEnabled={stockMultiSort}
                        align="right"
                      />
                      <SortableHeaderCell
                        label="Monthly AMC"
                        sortKey="amcUnits"
                        criteria={stockSortCriteria}
                        onSort={(key, add) =>
                          setStockSortCriteria((prev) =>
                            toggleMultiSortCriterion(prev, key, add)
                          )
                        }
                        multiSortEnabled={stockMultiSort}
                        align="right"
                      />
                      <SortableHeaderCell
                        label="National MOS"
                        sortKey="nationalMos"
                        criteria={stockSortCriteria}
                        onSort={(key, add) =>
                          setStockSortCriteria((prev) =>
                            toggleMultiSortCriterion(prev, key, add)
                          )
                        }
                        multiSortEnabled={stockMultiSort}
                        align="right"
                      />
                      <SortableHeaderCell
                        label="Post-Pipeline"
                        sortKey="totalMos"
                        criteria={stockSortCriteria}
                        onSort={(key, add) =>
                          setStockSortCriteria((prev) =>
                            toggleMultiSortCriterion(prev, key, add)
                          )
                        }
                        multiSortEnabled={stockMultiSort}
                        align="right"
                      />
                      <SortableHeaderCell
                        label="Hub Stockout %"
                        sortKey="stockoutRatePct"
                        criteria={stockSortCriteria}
                        onSort={(key, add) =>
                          setStockSortCriteria((prev) =>
                            toggleMultiSortCriterion(prev, key, add)
                          )
                        }
                        multiSortEnabled={stockMultiSort}
                        align="right"
                      />
                      <SortableHeaderCell
                        label="Expiry"
                        sortKey="expiryAlertsCount"
                        criteria={stockSortCriteria}
                        onSort={(key, add) =>
                          setStockSortCriteria((prev) =>
                            toggleMultiSortCriterion(prev, key, add)
                          )
                        }
                        multiSortEnabled={stockMultiSort}
                        align="right"
                      />
                      <SortableHeaderCell
                        label="Status"
                        sortKey="riskLevel"
                        criteria={stockSortCriteria}
                        onSort={(key, add) =>
                          setStockSortCriteria((prev) =>
                            toggleMultiSortCriterion(prev, key, add)
                          )
                        }
                        multiSortEnabled={stockMultiSort}
                      />
                      <th className="text-right font-semibold px-3 py-3">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAndSortedSkus.map((sku) => {
                      const stats = getSkuStockoutStats(sku);
                      const isSelected = inspectedSku?.id === sku.id;
                      return (
                        <tr
                          key={sku.id}
                          onClick={() => setInspectedItemId(sku.id)}
                          className={`cursor-pointer transition-colors ${
                            isSelected ? 'bg-[#0E4D6B]/5' : 'hover:bg-slate-50/80'
                          }`}
                        >
                          <td className="px-3 py-2.5 font-semibold text-slate-900">
                            {sku.name}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-600">
                            {sku.abcClass}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 whitespace-nowrap">
                            {sku.unitLabel}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                            {sku.nationalSohUnits.toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                            {sku.amcUnits.toLocaleString()}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {sku.nationalMos.toFixed(2)}m
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-[#0E4D6B] font-semibold whitespace-nowrap">
                            {sku.totalMos.toFixed(2)}m
                          </td>
                          <td
                            className={`px-3 py-2.5 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                              stats.stockoutRatePct > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                            }`}
                          >
                            {stats.stockoutRatePct.toFixed(1)}% ({stats.stockedOutBranches}/{stats.totalBranches})
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {sku.expiryAlertsCount}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            <StatusText status={sku.riskLevel} className="text-[11px]" />
                          </td>
                          <td
                            className="px-3 py-2.5 text-right whitespace-nowrap"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-2">
                              {canEditStock && (
                                <button
                                  type="button"
                                  onClick={() => onOpenStockEditor(sku.id)}
                                  className="text-[11px] font-semibold text-slate-700 hover:text-[#0E4D6B] hover:underline cursor-pointer"
                                >
                                  Edit
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onSelectSku(sku.id)}
                                className="text-[11px] font-semibold text-[#0E4D6B] hover:underline cursor-pointer"
                              >
                                360°
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>

            {/* Selected Item Instant 9-Hub Status Breakdown */}
            {inspectedSku && inspectedStats && (
              <div className="border border-slate-200 rounded-md p-4 space-y-4 bg-slate-50/40">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200">
                  <div>
                    <p className="font-mono text-[11px] text-slate-500">
                      Selected Item Breakdown · Class {inspectedSku.abcClass} · {inspectedSku.unitLabel}
                      {inspectedSku.orderCode ? ` · Linked Order ${inspectedSku.orderCode}` : ''}
                    </p>
                    <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                      {inspectedSku.name}
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusText status={inspectedSku.riskLevel} />
                    {canEditStock && (
                      <button
                        type="button"
                        onClick={() => onOpenStockEditor(inspectedSku.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#0E4D6B]" />
                        <span>Update Stock</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onSelectSku(inspectedSku.id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md whitespace-nowrap cursor-pointer"
                    >
                      <span>Port &amp; Refill 360°</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-white border border-slate-200 rounded-md p-3">
                    <p className="text-[11px] text-slate-500">Item Stockout Rate</p>
                    <p
                      className={`font-mono tabular-nums text-lg font-bold mt-0.5 ${
                        inspectedStats.stockoutRatePct > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                      }`}
                    >
                      {inspectedStats.stockoutRatePct.toFixed(1)}%
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {inspectedStats.stockedOutBranches} of {inspectedStats.totalBranches} hubs at 0
                    </p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-md p-3">
                    <p className="text-[11px] text-slate-500">National SOH</p>
                    <p className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                      {inspectedSku.nationalMos.toFixed(2)} mo
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      {inspectedSku.nationalSohUnits.toLocaleString()} {inspectedSku.unitLabel}
                    </p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-md p-3">
                    <p className="text-[11px] text-slate-500">Post-Pipeline MOS</p>
                    <p className="font-mono tabular-nums text-lg font-bold text-[#0E4D6B] mt-0.5">
                      {inspectedSku.totalMos.toFixed(2)} mo
                    </p>
                    <p className="font-mono text-[11px] text-slate-500">
                      +{inspectedSku.pipelineMos.toFixed(2)}m incoming
                    </p>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-md p-3">
                    <p className="text-[11px] text-slate-500">Expiry Alerts</p>
                    <p className="font-mono tabular-nums text-lg font-bold text-[#B45309] mt-0.5">
                      {inspectedSku.expiryAlertsCount}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {inspectedSku.flaggedBatch ?? 'FEFO Monitored'}
                    </p>
                  </div>
                </div>

                <p className="text-xs text-slate-700 bg-white border border-slate-200 rounded-md px-3.5 py-2.5">
                  <strong className="text-slate-900">Recommended Action:</strong> {inspectedSku.actionNote}
                </p>

                <div>
                  <p className="text-xs font-semibold text-slate-700 mb-2">
                    Hub &amp; Regional Branch Status ({inspectedSku.regions.length} Locations incl. CWH &amp; Dessie)
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                    {inspectedSku.regions.map((reg) => (
                      <div
                        key={reg.branch}
                        className={`p-2.5 rounded-md border text-xs ${
                          reg.status === 'Stockout'
                            ? 'bg-red-50/70 border-red-200'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <p className="font-semibold text-slate-900 truncate">
                          {reg.branch === 'DKT Central Warehouse' ? 'CWH (DKT Central Warehouse)' : reg.branch}
                        </p>
                        <p className="font-mono tabular-nums text-[11px] text-slate-600 mt-0.5">
                          {reg.sohUnits.toLocaleString()} · {reg.mos.toFixed(2)}m
                        </p>
                        <div className="mt-1">
                          <StatusText status={reg.status} className="text-[11px]" />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </section>

      {/* SMT Fig. P1: National MOS vs Post-Pipeline Total MOS */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200 mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Incoming Pipeline Lifts Near-Stockout SKUs
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              National MOS vs. Post-Pipeline Total MOS across 0–14 mo SKUs (5–12 mo policy Min–Max band). Click any bar below for Port &amp; Refill 360° drawer.
            </p>
          </div>
        </div>

        <StockMosChart skus={skus} onSelectSku={onSelectSku} height={350} />
      </section>

      {/* End-to-End Pipeline Shipment Status (Multi-Sortable Table + Cards) */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col gap-3 pb-4 border-b border-slate-200">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Pipeline Shipment Status — Production, Transit, Djibouti Port &amp; DKT Central Warehouse
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Showing {filteredAndSortedOrders.length} of {orders.length} consignments · Sort multi-column or inspect shipment stages
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
                <button
                  type="button"
                  onClick={() => setOrderViewMode('table')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
                    orderViewMode === 'table'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  Table
                </button>
                <button
                  type="button"
                  onClick={() => setOrderViewMode('cards')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer ${
                    orderViewMode === 'cards'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  Cards
                </button>
              </div>

              {canEditPipeline && (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenImportExport('pipeline')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-[#0E4D6B]" />
                    Import / Export Pipeline
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenOrderEditor(null)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add / Update Shipment
                  </button>
                </>
              )}
            </div>
          </div>

          {orders.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-col xl:flex-row gap-3 items-stretch xl:items-center justify-between">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <label htmlFor="pipeline-table-search" className="sr-only">
                    Search shipments by order code, product, origin, destination, status, or EDD
                  </label>
                  <input
                    id="pipeline-table-search"
                    type="search"
                    value={orderFilters.search}
                    onChange={(e) =>
                      setOrderFilters((prev) => ({ ...prev, search: e.target.value }))
                    }
                    placeholder="Search order code (ORD-01), product, origin, status, EDD..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0E4D6B]"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md">
                    {(
                      [
                        ['ALL', `All (${orders.length})`],
                        ['PORT_JACROS', 'At Port / DKT Central WH'],
                        ['HIGH_RISK', 'High Risk & Watch'],
                        ['PRE_SHIPMENT', 'Plan / PO / Transit'],
                        ['RECEIVED', 'Received'],
                      ] as Array<[OrderPresetFilter, string]>
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() =>
                          setOrderFilters((prev) => ({ ...prev, preset: key }))
                        }
                        className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          orderFilters.preset === key
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setOrderAdvOpen((prev) => !prev)}
                    aria-expanded={orderAdvOpen}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border whitespace-nowrap cursor-pointer ${
                      orderAdvOpen || orderAdvancedCount > 0
                        ? 'border-[#0E4D6B] bg-[#0E4D6B]/10 text-[#0E4D6B]'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    <span>
                      Filters{orderAdvancedCount > 0 ? ` (${orderAdvancedCount})` : ''}
                    </span>
                  </button>
                </div>
              </div>

              {orderAdvOpen && (
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Shipment Risk Tag
                    </label>
                    <select
                      aria-label="Filter shipments by risk tag"
                      value={orderFilters.riskTag}
                      onChange={(e) =>
                        setOrderFilters((prev) => ({
                          ...prev,
                          riskTag: e.target.value as OrderFilterState['riskTag'],
                        }))
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white"
                    >
                      <option value="ALL">All Risk Tags</option>
                      <option value="HIGH RISK">HIGH RISK</option>
                      <option value="WATCH">WATCH</option>
                      <option value="LOW RISK">LOW RISK</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Specific Pipeline Stage (0–5)
                    </label>
                    <div className="flex gap-1.5">
                      <select
                        aria-label="Filter shipments by stage"
                        value={orderFilters.stageIndex}
                        onChange={(e) =>
                          setOrderFilters((prev) => ({
                            ...prev,
                            stageIndex: e.target.value as OrderFilterState['stageIndex'],
                          }))
                        }
                        className="flex-1 min-w-0 px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white"
                      >
                        <option value="ALL">All Stages</option>
                        {SHIPMENT_STAGES.map((stage, idx) => (
                          <option key={stage} value={String(idx)}>
                            Stage {idx + 1}: {stage}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => setOrderFilters(DEFAULT_ORDER_FILTERS)}
                        className="px-2.5 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-sm cursor-pointer shrink-0"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <ActiveSortBar
                criteria={orderSortCriteria}
                labels={ORDER_SORT_LABELS}
                multiSortEnabled={orderMultiSort}
                onToggleMultiSort={() => setOrderMultiSort((prev) => !prev)}
                onFlipDirection={(key) =>
                  setOrderSortCriteria((prev) =>
                    prev.map((c) =>
                      c.key === key
                        ? { ...c, direction: c.direction === 'asc' ? 'desc' : 'asc' }
                        : c
                    )
                  )
                }
                onRemoveCriterion={(key) =>
                  setOrderSortCriteria((prev) => prev.filter((c) => c.key !== key))
                }
                onResetSort={() =>
                  setOrderSortCriteria([
                    { key: 'riskTag', direction: 'asc' },
                    { key: 'stageIndex', direction: 'desc' },
                  ])
                }
              />
            </div>
          )}
        </div>

        {orders.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              No Pipeline Shipments Entered Yet
            </p>
            <p className="text-xs text-slate-500 max-w-lg mx-auto">
              Import the weekly Procurement shipment CSV or add active consignments (PO, transit, Djibouti port, DKT Central Warehouse) to track live pipeline relief.
            </p>
            {canEditPipeline && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenImportExport('pipeline')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5 text-[#0E4D6B]" />
                  Import Pipeline CSV
                </button>
                <button
                  type="button"
                  onClick={() => onOpenOrderEditor(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Shipment
                </button>
              </div>
            )}
          </div>
        ) : filteredAndSortedOrders.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No pipeline shipments match your current filters.
            </p>
            <button
              type="button"
              onClick={() => setOrderFilters(DEFAULT_ORDER_FILTERS)}
              className="mt-3 px-4 py-2 text-xs font-medium text-white bg-[#0E4D6B] rounded-md hover:bg-[#0A3A52] cursor-pointer"
            >
              Show All {orders.length} Orders
            </button>
          </div>
        ) : orderViewMode === 'table' ? (
          <div className="border border-slate-200 rounded-md overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <SortableHeaderCell
                    label="Order"
                    sortKey="orderCode"
                    criteria={orderSortCriteria}
                    onSort={(key, add) =>
                      setOrderSortCriteria((prev) =>
                        toggleMultiSortCriterion(prev, key, add)
                      )
                    }
                    multiSortEnabled={orderMultiSort}
                  />
                  <SortableHeaderCell
                    label="Product"
                    sortKey="skuName"
                    criteria={orderSortCriteria}
                    onSort={(key, add) =>
                      setOrderSortCriteria((prev) =>
                        toggleMultiSortCriterion(prev, key, add)
                      )
                    }
                    multiSortEnabled={orderMultiSort}
                    className="min-w-[160px]"
                  />
                  <SortableHeaderCell
                    label="Quantity"
                    sortKey="quantityUnits"
                    criteria={orderSortCriteria}
                    onSort={(key, add) =>
                      setOrderSortCriteria((prev) =>
                        toggleMultiSortCriterion(prev, key, add)
                      )
                    }
                    multiSortEnabled={orderMultiSort}
                    align="right"
                  />
                  <SortableHeaderCell
                    label="Origin"
                    sortKey="origin"
                    criteria={orderSortCriteria}
                    onSort={(key, add) =>
                      setOrderSortCriteria((prev) =>
                        toggleMultiSortCriterion(prev, key, add)
                      )
                    }
                    multiSortEnabled={orderMultiSort}
                  />
                  <SortableHeaderCell
                    label="Stage & Status"
                    sortKey="stageIndex"
                    criteria={orderSortCriteria}
                    onSort={(key, add) =>
                      setOrderSortCriteria((prev) =>
                        toggleMultiSortCriterion(prev, key, add)
                      )
                    }
                    multiSortEnabled={orderMultiSort}
                    className="min-w-[180px]"
                  />
                  <SortableHeaderCell
                    label="EDD"
                    sortKey="edd"
                    criteria={orderSortCriteria}
                    onSort={(key, add) =>
                      setOrderSortCriteria((prev) =>
                        toggleMultiSortCriterion(prev, key, add)
                      )
                    }
                    multiSortEnabled={orderMultiSort}
                  />
                  <SortableHeaderCell
                    label="MOS Lift"
                    sortKey="mosDelta"
                    criteria={orderSortCriteria}
                    onSort={(key, add) =>
                      setOrderSortCriteria((prev) =>
                        toggleMultiSortCriterion(prev, key, add)
                      )
                    }
                    multiSortEnabled={orderMultiSort}
                    align="right"
                  />
                  <SortableHeaderCell
                    label="Value (USD)"
                    sortKey="estimatedValueUsd"
                    criteria={orderSortCriteria}
                    onSort={(key, add) =>
                      setOrderSortCriteria((prev) =>
                        toggleMultiSortCriterion(prev, key, add)
                      )
                    }
                    multiSortEnabled={orderMultiSort}
                    align="right"
                  />
                  <SortableHeaderCell
                    label="Risk"
                    sortKey="riskTag"
                    criteria={orderSortCriteria}
                    onSort={(key, add) =>
                      setOrderSortCriteria((prev) =>
                        toggleMultiSortCriterion(prev, key, add)
                      )
                    }
                    multiSortEnabled={orderMultiSort}
                  />
                  <th className="text-right font-semibold px-3 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAndSortedOrders.map((order) => (
                  <tr key={order.orderCode} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-3 py-2.5 font-mono font-bold text-[#0E4D6B] whitespace-nowrap">
                      {order.orderCode}
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => onSelectSku(order.skuId)}
                        className="font-semibold text-slate-900 hover:text-[#0E4D6B] hover:underline text-left cursor-pointer"
                      >
                        {order.skuName}
                      </button>
                      <p className="text-[11px] text-slate-500">Dest: {order.destination}</p>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                      {order.quantityLabel}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{order.origin}</td>
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">
                        {SHIPMENT_STAGES[order.stageIndex]} ({order.stageIndex + 1}/6)
                      </p>
                      <p className="text-[11px] text-slate-500">{order.currentStatus}</p>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                      {order.edd}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-[#0E4D6B] whitespace-nowrap">
                      {order.mosImpactLabel}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {order.estimatedValueUsd
                        ? `$${order.estimatedValueUsd.toLocaleString()}`
                        : '-'}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <StatusText status={order.riskTag} className="text-[11px]" />
                    </td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        {canEditPipeline && (
                          <button
                            type="button"
                            onClick={() => onOpenOrderEditor(order.orderCode)}
                            className="text-[11px] font-semibold text-slate-700 hover:text-[#0E4D6B] hover:underline cursor-pointer"
                          >
                            Edit
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectSku(order.skuId)}
                          className="text-[11px] font-semibold text-[#0E4D6B] hover:underline cursor-pointer"
                        >
                          360°
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredAndSortedOrders.map((order) => (
              <div
                key={order.orderCode}
                className={`text-left rounded-md border p-4 transition-colors flex flex-col justify-between gap-3 ${
                  order.riskTag === 'HIGH RISK'
                    ? 'border-red-200 bg-red-50/25 hover:border-red-400'
                    : 'border-slate-200 bg-white hover:border-[#0E4D6B]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <button
                        type="button"
                        onClick={() => onSelectSku(order.skuId)}
                        className="font-display text-sm font-bold text-slate-900 hover:text-[#0E4D6B] hover:underline text-left cursor-pointer"
                      >
                        {order.skuName}
                      </button>
                      <p className="font-mono text-xs text-slate-500 mt-0.5">
                        {order.orderCode} · Class {order.abcClass} · {order.quantityLabel}
                      </p>
                    </div>
                    <StatusText status={order.riskTag} />
                  </div>

                  {/* Route Flow */}
                  <div className="mt-3 grid grid-cols-3 gap-2 bg-slate-50 border border-slate-200/80 rounded-sm p-2.5 text-[11px]">
                    <div>
                      <span className="text-slate-400 font-medium block">From</span>
                      <span className="text-slate-800 font-medium leading-tight block mt-0.5">
                        {order.origin}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#C81E24] font-medium block">Currently Now</span>
                      <span className="text-slate-900 font-semibold leading-tight block mt-0.5">
                        {order.currentStatus}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400 font-medium block">Destination</span>
                      <span className="text-slate-800 font-medium leading-tight block mt-0.5">
                        {order.destination}
                      </span>
                    </div>
                  </div>

                  {/* 6-Stage Shipment Progress Bar */}
                  <div className="mt-3">
                    <div className="grid grid-cols-6 gap-1">
                      {SHIPMENT_STAGES.map((stage, idx) => {
                        const isCompleted = idx < order.stageIndex;
                        const isCurrent = idx === order.stageIndex;
                        return (
                          <div key={stage} className="space-y-1">
                            <div
                              className={`h-1.5 rounded-xs ${
                                isCurrent
                                  ? order.stageIndex === 5
                                    ? 'bg-[#16A34A]'
                                    : 'bg-[#C81E24]'
                                  : isCompleted
                                  ? 'bg-[#0E4D6B]'
                                  : 'bg-slate-200'
                              }`}
                            />
                            <span
                              className={`block text-[10px] truncate ${
                                isCurrent
                                  ? 'font-semibold text-slate-900'
                                  : isCompleted
                                  ? 'text-slate-600'
                                  : 'text-slate-400'
                              }`}
                            >
                              {stage}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="pt-2.5 border-t border-slate-200/80 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-slate-600">EDD: {order.edd}</span>
                    <span className="font-mono font-semibold text-[#0E4D6B]">
                      {order.mosImpactLabel}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <p className="text-xs text-slate-600 line-clamp-1">{order.actionGuidance}</p>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {canEditPipeline && (
                        <button
                          type="button"
                          onClick={() => onOpenOrderEditor(order.orderCode)}
                          aria-label={`Edit shipment ${order.orderCode}`}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 whitespace-nowrap cursor-pointer"
                        >
                          <Pencil className="w-3 h-3 text-[#0E4D6B]" />
                          Edit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSelectSku(order.skuId)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E4D6B] hover:underline whitespace-nowrap cursor-pointer"
                      >
                        Port &amp; Refill 360°
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Departmental Operational Tasks & Connected KPIs (Hidden when Department SMT hides Ops KPIs) */}
      {!hideOperationsKpis && departmentTasks.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 border-b border-slate-200">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Team Operational Tasks &amp; Live Sync Check-Off
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {canEditDepartmentTasks
                  ? 'Check off your team tasks below — completions sync live to SMT Executive and Administrator dashboards'
                  : 'Departmental task status'}
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-700">
              <span className="inline-flex items-center gap-1.5 text-slate-600">
                <Radio
                  className={`w-3.5 h-3.5 ${
                    sseConnected ? 'text-[#16A34A]' : 'text-slate-400'
                  }`}
                />
                {sseConnected ? 'Live Sync On' : 'Local Cache'}
              </span>
              <span className="font-bold text-[#0E4D6B]">
                {departmentTasks.filter((t) => t.completed).length} / {departmentTasks.length} Done
              </span>
            </div>
          </div>

          <ul className="divide-y divide-slate-100 mt-2">
            {departmentTasks.map((task) => (
              <li key={task.id} className="py-2.5">
                {canEditDepartmentTasks && onToggleTask ? (
                  <button
                    type="button"
                    onClick={() => onToggleTask(task.id)}
                    className="w-full text-left flex items-start justify-between gap-3 group cursor-pointer"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      {task.completed ? (
                        <CheckSquare className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-300 group-hover:text-slate-600 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-medium ${
                            task.completed ? 'text-slate-500 line-through' : 'text-slate-900'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {task.department} · {task.cadence} · Owner: {task.owner} · Connected: {task.connectedKpis.join(', ')}
                        </p>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-semibold shrink-0 ${
                        task.completed ? 'text-[#15803D]' : 'text-slate-500'
                      }`}
                    >
                      {task.completed ? 'Verified' : 'Pending'}
                    </span>
                  </button>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      {task.completed ? (
                        <CheckSquare className="w-4 h-4 text-[#16A34A] shrink-0 mt-0.5" />
                      ) : (
                        <Square className="w-4 h-4 text-slate-300 shrink-0 mt-0.5" />
                      )}
                      <div className="min-w-0">
                        <p
                          className={`text-xs font-medium ${
                            task.completed ? 'text-slate-500 line-through' : 'text-slate-900'
                          }`}
                        >
                          {task.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {task.department} · {task.cadence} · {task.connectedKpis.join(', ')}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                      {task.completed ? 'Verified' : 'Pending'}
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>

          {recentActivity.length > 0 && (
            <div className="mt-4 pt-3 border-t border-slate-200">
              <p className="text-[11px] font-semibold text-slate-700 mb-1.5">
                Recent Live Team Sync Feed
              </p>
              <ul className="space-y-1 text-[11px] text-slate-600">
                {recentActivity.slice(0, 4).map((entry) => (
                  <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <strong className="text-slate-900">{entry.displayName}</strong> — {entry.action}
                    </span>
                    <span className="font-mono text-slate-400">
                      {new Date(entry.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* Monthly National Demand & Pipeline Arrival Calendar */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="pb-3 border-b border-slate-200 mb-4">
          <h2 className="font-display text-base font-bold text-slate-900">
            Monthly National Demand &amp; Pipeline Arrival Calendar
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Live milestones derived from imported procurement consignments &amp; demand records
          </p>
        </div>
        <DemandCalendarChart demandSeries={demandSeries} milestones={milestones} height={220} />
      </section>
        </>
      )}
    </div>
  );
}
