import { useMemo, useState } from 'react';
import {
  BookOpen,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  InventorySheetId,
  MonthlyRiskAnalysisRow,
  MonthlyRiskOverride,
  SortCriterion,
  StockSku,
} from '../types/dashboard';
import {
  DEFAULT_MONTHLY_RISK_FILTERS,
  MONTHLY_POLICY_DEFAULT_MIN_MOS,
  MONTHLY_POLICY_MAX_MOS,
  buildMonthlyRiskRows,
  evaluateMonthlyPolicyRisk,
  exportMonthlyRiskCsv,
  filterMonthlyRiskRows,
  sortMonthlyRiskRows,
  type MonthlyRiskFilterState,
  type MonthlyRiskSortKey,
} from '../utils/monthlyRisk';
import { toggleMultiSortCriterion } from '../utils/tableFilters';
import { ActiveSortBar, SortableHeaderCell } from './TableSortControls';

interface MonthlyRiskMitigationSheetProps {
  skus: StockSku[];
  monthlyRiskOverrides: Record<string, MonthlyRiskOverride>;
  canEdit: boolean;
  onSaveOverride: (skuId: string, override: MonthlyRiskOverride) => void;
  onOpenStockEditor: (skuId: string | null) => void;
  onOpenImportExport: () => void;
  onSwitchSheet: (sheet: InventorySheetId) => void;
}

const MONTHLY_RISK_SORT_LABELS: Record<MonthlyRiskSortKey, string> = {
  productName: 'Product',
  abcClass: 'Class',
  nationalSohUnits: 'National SOH',
  amcUnits: 'AMC',
  minMosMonths: 'Min MOS',
  minQtyUnits: 'Min Qty',
  maxQtyUnits: 'Max Qty',
  currentMos: 'Current MOS',
  totalMos: 'Total MOS',
  riskClassification: 'Risk Level',
  mitigationStatus: 'Mitigation Status',
};

function RiskBadge({ risk }: { risk: MonthlyRiskAnalysisRow['riskClassification'] }) {
  if (risk === 'HIGH RISK') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-bold rounded-sm bg-red-50 text-[#991B1B] border border-red-200 whitespace-nowrap">
        <span className="w-2 h-2 rounded-full bg-[#DC2626]" aria-hidden="true" />
        HIGH RISK (Stockout)
      </span>
    );
  }
  if (risk === 'MEDIUM RISK') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-bold rounded-sm bg-amber-50 text-[#9A3412] border border-amber-200 whitespace-nowrap">
        <span className="w-2 h-2 rounded-full bg-[#EA580C]" aria-hidden="true" />
        MEDIUM RISK (Excess)
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-bold rounded-sm bg-emerald-50 text-[#166534] border border-emerald-200 whitespace-nowrap">
      <span className="w-2 h-2 rounded-full bg-[#16A34A]" aria-hidden="true" />
      LOW RISK (Optimal)
    </span>
  );
}

export function MonthlyRiskMitigationSheet({
  skus,
  monthlyRiskOverrides,
  canEdit,
  onSaveOverride,
  onOpenStockEditor,
  onOpenImportExport,
  onSwitchSheet,
}: MonthlyRiskMitigationSheetProps) {
  const [filters, setFilters] = useState<MonthlyRiskFilterState>(DEFAULT_MONTHLY_RISK_FILTERS);
  const [advOpen, setAdvOpen] = useState(false);
  const [multiSort, setMultiSort] = useState(false);
  const [sortCriteria, setSortCriteria] = useState<SortCriterion<MonthlyRiskSortKey>[]>([
    { key: 'riskClassification', direction: 'asc' },
    { key: 'currentMos', direction: 'asc' },
  ]);

  // Edit Mitigation Plan modal state
  const [editingRow, setEditingRow] = useState<MonthlyRiskAnalysisRow | null>(null);
  const [draftMinMos, setDraftMinMos] = useState<number>(MONTHLY_POLICY_DEFAULT_MIN_MOS);
  const [draftMovNote, setDraftMovNote] = useState('');
  const [draftAction, setDraftAction] = useState('');
  const [draftOwner, setDraftOwner] = useState('');
  const [draftTargetDate, setDraftTargetDate] = useState('');
  const [draftStatus, setDraftStatus] = useState<'Open' | 'In Progress' | 'Mitigated'>('Open');

  const allRows = useMemo(
    () => buildMonthlyRiskRows(skus, monthlyRiskOverrides),
    [skus, monthlyRiskOverrides]
  );

  const summary = useMemo(() => {
    const highRisk = allRows.filter((r) => r.riskClassification === 'HIGH RISK').length;
    const mediumRisk = allRows.filter((r) => r.riskClassification === 'MEDIUM RISK').length;
    const lowRisk = allRows.filter((r) => r.riskClassification === 'LOW RISK').length;
    const totalResupplyGap = allRows.reduce((acc, r) => acc + r.gapToMinUnits, 0);
    const totalExcessUnits = allRows.reduce((acc, r) => acc + r.excessOverMaxUnits, 0);
    const openMitigations = allRows.filter(
      (r) => r.riskClassification !== 'LOW RISK' && r.mitigationStatus !== 'Mitigated'
    ).length;
    return {
      total: allRows.length,
      highRisk,
      mediumRisk,
      lowRisk,
      totalResupplyGap,
      totalExcessUnits,
      openMitigations,
    };
  }, [allRows]);

  const filteredAndSortedRows = useMemo(() => {
    const filtered = filterMonthlyRiskRows(allRows, filters);
    return sortMonthlyRiskRows(filtered, sortCriteria);
  }, [allRows, filters, sortCriteria]);

  const advancedCount = useMemo(() => {
    let count = 0;
    if (filters.abcClass !== 'ALL') count += 1;
    if (filters.mitigationStatus !== 'ALL') count += 1;
    if (filters.pipelineCoverage !== 'ALL') count += 1;
    return count;
  }, [filters]);

  const openEditModal = (row: MonthlyRiskAnalysisRow) => {
    setEditingRow(row);
    setDraftMinMos(row.minMosMonths);
    setDraftMovNote(row.movementHistoryNote);
    setDraftAction(row.mitigationAction);
    setDraftOwner(row.mitigationOwner);
    setDraftTargetDate(row.targetCompletionDate);
    setDraftStatus(row.mitigationStatus);
  };

  const draftPreview = useMemo(() => {
    if (!editingRow) return null;
    return evaluateMonthlyPolicyRisk({
      nationalSohUnits: editingRow.nationalSohUnits,
      amcUnits: editingRow.amcUnits,
      minMosMonths: draftMinMos,
      maxMosMonths: MONTHLY_POLICY_MAX_MOS,
    });
  }, [editingRow, draftMinMos]);

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow || !canEdit) return;
    onSaveOverride(editingRow.skuId, {
      minMosMonths: Math.max(1, Math.min(11, Math.round(draftMinMos))),
      movementHistoryNote: draftMovNote.trim(),
      mitigationAction: draftAction.trim(),
      mitigationOwner: draftOwner.trim(),
      targetCompletionDate: draftTargetDate.trim(),
      mitigationStatus: draftStatus,
      updatedAt: new Date().toISOString().slice(0, 10),
    });
    setEditingRow(null);
  };

  const handleExportCsv = () => {
    const csv = exportMonthlyRiskCsv(filteredAndSortedRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `DKT_Monthly_Stock_Status_Risk_Mitigation_${new Date()
      .toISOString()
      .slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header + 4-Card Policy Summary */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Monthly Stock Status Analysis &amp; Risk Mitigation Plan
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              National Min–Max Policy Engine · Max Stock: {MONTHLY_POLICY_MAX_MOS} MOS · Safety
              Stock (Min): {MONTHLY_POLICY_DEFAULT_MIN_MOS} MOS baseline (adjustable per Item
              Movement History)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSwitchSheet('user_guide')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0E4D6B] bg-[#0E4D6B]/10 hover:bg-[#0E4D6B]/15 rounded-md whitespace-nowrap cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              Policy User Guide (Read Me)
            </button>
            {allRows.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#0E4D6B]" />
                Export Risk CSV
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={onOpenImportExport}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md whitespace-nowrap cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Import / Export CSV
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">
              High Risk (Stockout · Stock &lt; Min)
            </p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#DC2626] mt-1">
              {summary.highRisk} / {summary.total}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Immediate resupply required · Deficit:{' '}
              <strong className="font-mono">{summary.totalResupplyGap.toLocaleString('en-US')}</strong>{' '}
              units
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">
              Medium Risk (Excess · Stock &gt; 12m Max)
            </p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#EA580C] mt-1">
              {summary.mediumRisk} / {summary.total}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Stop ordering / redistribute · Excess:{' '}
              <strong className="font-mono">
                {summary.totalExcessUnits.toLocaleString('en-US')}
              </strong>{' '}
              units
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">
              Low Risk (Optimal · Min ≤ Stock ≤ 12m)
            </p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#16A34A] mt-1">
              {summary.lowRisk} / {summary.total}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Within national Min–Max policy corridor (no action required)
            </p>
          </div>

          <div className="p-5">
            <p className="text-xs font-medium text-slate-500">Open Risk Mitigation Actions</p>
            <p className="font-mono tabular-nums text-3xl font-bold text-[#0E4D6B] mt-1">
              {summary.openMitigations}
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Active stockout &amp; excess mitigation items tracked live
            </p>
          </div>
        </div>
      </section>

      {/* Monthly Risk & Mitigation Table */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              National Min–Max Risk Matrix &amp; Mitigation Tracker
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Showing {filteredAndSortedRows.length} of {allRows.length} products · Min Qty = AMC ×
              Min MOS · Max Qty = AMC × {MONTHLY_POLICY_MAX_MOS}
            </p>
          </div>
          {canEdit && (
            <span className="text-[11px] font-medium text-slate-500">
              Click <strong>Edit Plan</strong> on any SKU to adjust Min MOS from item movement
              history or update mitigation actions
            </span>
          )}
        </div>

        {allRows.length === 0 ? (
          <div className="py-12 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              No National Stock Items Loaded Yet
            </p>
            <p className="text-xs text-slate-500 max-w-lg mx-auto">
              Import the Weekly Stock Status CSV or add stock items to automatically calculate
              National Min–Max quantities, Current MOS, and Risk Mitigation Plans.
            </p>
            {canEdit && (
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onOpenImportExport}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  Import Stock CSV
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
            {/* Search & Filters */}
            <div className="flex flex-col xl:flex-row gap-3 items-stretch xl:items-center justify-between">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <label htmlFor="monthly-risk-search" className="sr-only">
                  Search monthly risk table by product, mitigation plan, or owner
                </label>
                <input
                  id="monthly-risk-search"
                  type="search"
                  value={filters.search}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, search: e.target.value }))
                  }
                  placeholder="Search product, risk action, movement note, or owner..."
                  className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0E4D6B]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Filter by monthly risk classification"
                  value={filters.riskClassification}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      riskClassification: e.target.value as MonthlyRiskFilterState['riskClassification'],
                    }))
                  }
                  className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
                >
                  <option value="ALL">All Risk Levels ({allRows.length})</option>
                  <option value="HIGH RISK">HIGH RISK — Stockout ({summary.highRisk})</option>
                  <option value="MEDIUM RISK">MEDIUM RISK — Wastage/Excess ({summary.mediumRisk})</option>
                  <option value="LOW RISK">LOW RISK — Optimal ({summary.lowRisk})</option>
                </select>

                <button
                  type="button"
                  onClick={() => setAdvOpen((prev) => !prev)}
                  aria-expanded={advOpen}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border whitespace-nowrap cursor-pointer ${
                    advOpen || advancedCount > 0
                      ? 'border-[#0E4D6B] bg-[#0E4D6B]/10 text-[#0E4D6B]'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  <span>
                    Advanced Filters{advancedCount > 0 ? ` (${advancedCount})` : ''}
                  </span>
                </button>
              </div>
            </div>

            {advOpen && (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    ABC Class
                  </label>
                  <select
                    aria-label="Filter monthly risk by ABC class"
                    value={filters.abcClass}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        abcClass: e.target.value as MonthlyRiskFilterState['abcClass'],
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
                    Mitigation Plan Status
                  </label>
                  <select
                    aria-label="Filter by mitigation status"
                    value={filters.mitigationStatus}
                    onChange={(e) =>
                      setFilters((prev) => ({
                        ...prev,
                        mitigationStatus: e.target.value as MonthlyRiskFilterState['mitigationStatus'],
                      }))
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white"
                  >
                    <option value="ALL">All Statuses</option>
                    <option value="Open">Open</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Mitigated">Mitigated</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Pipeline Coverage vs Min
                  </label>
                  <div className="flex gap-1.5">
                    <select
                      aria-label="Filter by pipeline coverage against minimum stock"
                      value={filters.pipelineCoverage}
                      onChange={(e) =>
                        setFilters((prev) => ({
                          ...prev,
                          pipelineCoverage: e.target.value as MonthlyRiskFilterState['pipelineCoverage'],
                        }))
                      }
                      className="flex-1 min-w-0 px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white"
                    >
                      <option value="ALL">All Coverage States</option>
                      <option value="NEEDS_ORDER">Still Below Min Even After Pipeline</option>
                      <option value="PIPELINE_COVERED">Stock Below Min, Covered by Pipeline</option>
                    </select>
                    <button
                      type="button"
                      onClick={() => setFilters(DEFAULT_MONTHLY_RISK_FILTERS)}
                      className="px-2.5 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-sm cursor-pointer shrink-0"
                    >
                      Reset
                    </button>
                  </div>
                </div>
              </div>
            )}

            <ActiveSortBar
              criteria={sortCriteria}
              labels={MONTHLY_RISK_SORT_LABELS}
              multiSortEnabled={multiSort}
              onToggleMultiSort={() => setMultiSort((prev) => !prev)}
              onFlipDirection={(key) =>
                setSortCriteria((prev) =>
                  prev.map((c) =>
                    c.key === key
                      ? { ...c, direction: c.direction === 'asc' ? 'desc' : 'asc' }
                      : c
                  )
                )
              }
              onRemoveCriterion={(key) =>
                setSortCriteria((prev) => prev.filter((c) => c.key !== key))
              }
              onResetSort={() =>
                setSortCriteria([
                  { key: 'riskClassification', direction: 'asc' },
                  { key: 'currentMos', direction: 'asc' },
                ])
              }
            />

            <div className="border border-slate-200 rounded-md overflow-x-auto">
              {filteredAndSortedRows.length === 0 ? (
                <div className="py-10 text-center space-y-2.5">
                  <p className="text-sm font-medium text-slate-700">
                    No monthly stock risk records match your search or filters.
                  </p>
                  <button
                    type="button"
                    onClick={() => setFilters(DEFAULT_MONTHLY_RISK_FILTERS)}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#0E4D6B] rounded-md hover:bg-[#0A3A52] cursor-pointer"
                  >
                    Clear Monthly Risk Filters
                  </button>
                </div>
              ) : (
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <SortableHeaderCell
                        label="Product & Movement History"
                        sortKey="productName"
                        criteria={sortCriteria}
                        onSort={(key, add) =>
                          setSortCriteria((prev) => toggleMultiSortCriterion(prev, key, add))
                        }
                        multiSortEnabled={multiSort}
                        className="min-w-[200px]"
                      />
                      <SortableHeaderCell
                        label="Class"
                        sortKey="abcClass"
                        criteria={sortCriteria}
                        onSort={(key, add) =>
                          setSortCriteria((prev) => toggleMultiSortCriterion(prev, key, add))
                        }
                        multiSortEnabled={multiSort}
                      />
                      <SortableHeaderCell
                        label="Current Stock"
                        sortKey="nationalSohUnits"
                        criteria={sortCriteria}
                        onSort={(key, add) =>
                          setSortCriteria((prev) => toggleMultiSortCriterion(prev, key, add))
                        }
                        multiSortEnabled={multiSort}
                        align="right"
                      />
                      <SortableHeaderCell
                        label="AMC"
                        sortKey="amcUnits"
                        criteria={sortCriteria}
                        onSort={(key, add) =>
                          setSortCriteria((prev) => toggleMultiSortCriterion(prev, key, add))
                        }
                        multiSortEnabled={multiSort}
                        align="right"
                      />
                      <SortableHeaderCell
                        label="Min Qty (Reorder)"
                        sortKey="minQtyUnits"
                        criteria={sortCriteria}
                        onSort={(key, add) =>
                          setSortCriteria((prev) => toggleMultiSortCriterion(prev, key, add))
                        }
                        multiSortEnabled={multiSort}
                        align="right"
                      />
                      <SortableHeaderCell
                        label="Max Qty (12m)"
                        sortKey="maxQtyUnits"
                        criteria={sortCriteria}
                        onSort={(key, add) =>
                          setSortCriteria((prev) => toggleMultiSortCriterion(prev, key, add))
                        }
                        multiSortEnabled={multiSort}
                        align="right"
                      />
                      <SortableHeaderCell
                        label="Current MOS"
                        sortKey="currentMos"
                        criteria={sortCriteria}
                        onSort={(key, add) =>
                          setSortCriteria((prev) => toggleMultiSortCriterion(prev, key, add))
                        }
                        multiSortEnabled={multiSort}
                        align="right"
                      />
                      <SortableHeaderCell
                        label="Risk Classification"
                        sortKey="riskClassification"
                        criteria={sortCriteria}
                        onSort={(key, add) =>
                          setSortCriteria((prev) => toggleMultiSortCriterion(prev, key, add))
                        }
                        multiSortEnabled={multiSort}
                      />
                      <SortableHeaderCell
                        label="Mitigation Plan & Status"
                        sortKey="mitigationStatus"
                        criteria={sortCriteria}
                        onSort={(key, add) =>
                          setSortCriteria((prev) => toggleMultiSortCriterion(prev, key, add))
                        }
                        multiSortEnabled={multiSort}
                        className="min-w-[260px]"
                      />
                      {canEdit && (
                        <th className="py-2.5 px-3 text-right font-semibold whitespace-nowrap">
                          Actions
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAndSortedRows.map((row) => (
                      <tr key={row.skuId} className="hover:bg-slate-50 align-top">
                        <td className="py-3 px-3">
                          <div className="font-semibold text-slate-900">{row.productName}</div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Unit: {row.unitLabel} · {row.movementHistoryNote}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-slate-700">
                          {row.abcClass}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {row.nationalSohUnits.toLocaleString('en-US')}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          {row.amcUnits.toLocaleString('en-US')}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          <div>{row.minQtyUnits.toLocaleString('en-US')}</div>
                          <div className="text-[10px] text-slate-400">
                            {row.minMosMonths}m safety
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700">
                          <div>{row.maxQtyUnits.toLocaleString('en-US')}</div>
                          <div className="text-[10px] text-slate-400">{row.maxMosMonths}m max</div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          <div
                            className={`font-bold ${
                              row.riskClassification === 'HIGH RISK'
                                ? 'text-[#DC2626]'
                                : row.riskClassification === 'MEDIUM RISK'
                                ? 'text-[#EA580C]'
                                : 'text-[#16A34A]'
                            }`}
                          >
                            {row.currentMos.toFixed(1)}m
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Total: {row.totalMos.toFixed(1)}m
                          </div>
                        </td>
                        <td className="py-3 px-3 space-y-1">
                          <RiskBadge risk={row.riskClassification} />
                          <div className="text-[11px] text-slate-600">{row.policyAction}</div>
                          {row.gapToMinUnits > 0 && (
                            <div className="text-[10px] font-mono text-[#991B1B]">
                              Shortfall to Min: {row.gapToMinUnits.toLocaleString('en-US')}{' '}
                              {row.unitLabel}
                            </div>
                          )}
                          {row.excessOverMaxUnits > 0 && (
                            <div className="text-[10px] font-mono text-[#9A3412]">
                              Excess &gt; 12m: {row.excessOverMaxUnits.toLocaleString('en-US')}{' '}
                              {row.unitLabel}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3 space-y-1">
                          <p className="text-slate-800 leading-relaxed">{row.mitigationAction}</p>
                          <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                            <span
                              className={`px-1.5 py-0.5 rounded-xs font-semibold ${
                                row.mitigationStatus === 'Mitigated'
                                  ? 'bg-emerald-50 text-[#166534]'
                                  : row.mitigationStatus === 'In Progress'
                                  ? 'bg-sky-50 text-[#0E4D6B]'
                                  : 'bg-amber-50 text-[#92400E]'
                              }`}
                            >
                              {row.mitigationStatus}
                            </span>
                            <span>Owner: {row.mitigationOwner}</span>
                            {row.targetCompletionDate && (
                              <span className="font-mono">Due: {row.targetCompletionDate}</span>
                            )}
                          </div>
                        </td>
                        {canEdit && (
                          <td className="py-3 px-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditModal(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-[#0E4D6B] bg-[#0E4D6B]/10 hover:bg-[#0E4D6B]/15 rounded-sm cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit Plan
                            </button>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}
      </section>

      {/* Edit Risk Mitigation Plan Modal */}
      {editingRow && canEdit && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="monthly-risk-edit-title"
        >
          <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-lg w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3
                  id="monthly-risk-edit-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  Risk Mitigation &amp; Safety Stock: {editingRow.productName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  National SOH: {editingRow.nationalSohUnits.toLocaleString('en-US')}{' '}
                  {editingRow.unitLabel} · AMC: {editingRow.amcUnits.toLocaleString('en-US')}/mo
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                aria-label="Close risk mitigation editor"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="min-mos-input"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Safety Stock Min MOS (Months · Item Mov History)
                  </label>
                  <input
                    id="min-mos-input"
                    type="number"
                    min={1}
                    max={11}
                    value={draftMinMos}
                    onChange={(e) => setDraftMinMos(Number(e.target.value) || 6)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
                <div>
                  <label
                    htmlFor="mitigation-status-select"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Mitigation Status
                  </label>
                  <select
                    id="mitigation-status-select"
                    value={draftStatus}
                    onChange={(e) =>
                      setDraftStatus(e.target.value as 'Open' | 'In Progress' | 'Mitigated')
                    }
                    className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white"
                  >
                    <option value="Open">Open</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Mitigated">Mitigated</option>
                  </select>
                </div>
              </div>

              {draftPreview && (
                <div className="p-3 bg-slate-50 border border-slate-200 rounded-md flex flex-wrap items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <div className="text-[11px] text-slate-600">
                      Min Qty: <strong className="font-mono">{draftPreview.minQtyUnits.toLocaleString('en-US')}</strong>{' '}
                      · Max Qty (12m):{' '}
                      <strong className="font-mono">{draftPreview.maxQtyUnits.toLocaleString('en-US')}</strong>{' '}
                      · Current MOS:{' '}
                      <strong className="font-mono">{draftPreview.currentMos.toFixed(1)}m</strong>
                    </div>
                    <div className="text-[11px] text-slate-500">{draftPreview.policyAction}</div>
                  </div>
                  <RiskBadge risk={draftPreview.riskClassification} />
                </div>
              )}

              <div>
                <label
                  htmlFor="mov-history-note"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Item Movement History Justification
                </label>
                <input
                  id="mov-history-note"
                  type="text"
                  maxLength={160}
                  value={draftMovNote}
                  onChange={(e) => setDraftMovNote(e.target.value)}
                  placeholder="e.g., Standard 6m safety stock based on 12m movement history"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div>
                <label
                  htmlFor="mitigation-action-input"
                  className="block font-semibold text-slate-700 mb-1"
                >
                  Risk Mitigation Plan &amp; Action
                </label>
                <textarea
                  id="mitigation-action-input"
                  rows={3}
                  maxLength={400}
                  value={draftAction}
                  onChange={(e) => setDraftAction(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-md"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="mitigation-owner-input"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Mitigation Owner
                  </label>
                  <input
                    id="mitigation-owner-input"
                    type="text"
                    maxLength={80}
                    value={draftOwner}
                    onChange={(e) => setDraftOwner(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label
                    htmlFor="mitigation-date-input"
                    className="block font-semibold text-slate-700 mb-1"
                  >
                    Target Completion Date
                  </label>
                  <input
                    id="mitigation-date-input"
                    type="date"
                    value={draftTargetDate}
                    onChange={(e) => setDraftTargetDate(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="px-4 py-2 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md cursor-pointer"
                >
                  Save &amp; Sync Risk Plan
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
