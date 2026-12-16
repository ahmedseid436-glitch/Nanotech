import { useMemo, useState, type ChangeEvent, type MouseEvent } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Calculator,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Pencil,
  Plus,
  Radio,
  RotateCcw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  MonitoringRiskStatus,
  NationalHubStock,
  NationalMonitoringRow,
  NationalMonthlySales,
  RoutineTaskRecord,
  SortCriterion,
  WorkspaceActivityEntry,
} from '../types/dashboard';
import {
  DEFAULT_MONITORING_FILTERS,
  INITIAL_NATIONAL_MONITORING_ROWS,
  MONITORING_HUB_FIELDS,
  MONITORING_SALES_FIELDS,
  MONITORING_WORKING_DAYS_BASE,
  MONITORING_WORKING_DAYS_MONTH,
  computeAdAmc,
  computeAItemStockoutSummary,
  computeAverageSalesFromMonths,
  computeJanToSepSum,
  computeNationalStock,
  computeProjectedOutOfStockDate,
  exportNationalMonitoringCsv,
  exportNationalMonitoringTemplateCsv,
  filterNationalMonitoringRows,
  parseNationalMonitoringCsv,
  recomputeMonitoringRow,
  slugifyMonitoringId,
  sortNationalMonitoringRows,
  type MonitoringSortKey,
  type NationalMonitoringFilters,
} from '../utils/nationalMonitoring';
import { toggleMultiSortCriterion } from '../utils/tableFilters';

type ColumnGroupView = 'ALL' | 'SOH' | 'SALES' | 'PIPELINE';

interface NationalMonitoringToolViewProps {
  rows: NationalMonitoringRow[];
  canEdit: boolean;
  hideOperationsKpis?: boolean;
  roleScopeLabel?: string;
  departmentTasks?: RoutineTaskRecord[];
  canEditDepartmentTasks?: boolean;
  onToggleTask?: (taskId: string) => void;
  onSaveRows: (nextRows: NationalMonitoringRow[], summaryLabel: string) => void;
  onRestoreDefaultSeed: () => void;
  onClearAll: () => void;
  onSelectSku?: (skuId: string) => void;
  recentActivity?: WorkspaceActivityEntry[];
  sseConnected?: boolean;
  importStatusLabel?: string | null;
  isAdmin?: boolean;
}

function createBlankRow(nextSno: number): NationalMonitoringRow {
  return recomputeMonitoringRow({
    id: `item-${Date.now()}`,
    sNo: nextSno,
    itemName: '',
    unit: 'Pcs',
    abcClass: 'A',
    hubs: {
      adama: 0,
      addisAbaba: 0,
      direDawa: 0,
      hawassa: 0,
      bahirDar: 0,
      dessie: 0,
      jimma: 0,
      centerSoh: 0,
    },
    nationalStock: 0,
    expiryDate: '',
    monthlySales: {
      jan2026: 0,
      feb2026: 0,
      mar2026: 0,
      apr2026: 0,
      may2026: 0,
      jun2026: 0,
      jul26: 0,
      aug26: 0,
      sep26: 0,
      oct26: 0,
      nov26: 0,
    },
    averageSales: 0,
    averageSalesOverride: null,
    dosDays: 0,
    adAmc: 0,
    projectedOutOfStockDate: 'No Demand',
    centralMos: 0,
    nationalMos: 0,
    pipelineQuantity: 0,
    pipelineStatus: '',
    edd: '',
    prRequestedDate: '',
    centralWhReceivedDate: '',
    procurementLeadTimeDays: null,
    pipelineMos: 0,
    totalMos: 0,
    minMos: 6,
    maxMos: 12,
    riskStatus: 'HIGH RISK',
    supplier: '',
    countryOfOrigin: '',
    mitigationPlan: '',
    riskResponseStatus: '',
  });
}

function downloadCsvFile(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function RiskBadge({ status }: { status: MonitoringRiskStatus }) {
  const style =
    status === 'HIGH RISK'
      ? 'bg-red-50 text-[#991B1B] border-red-200'
      : status === 'MEDIUM RISK'
      ? 'bg-amber-50 text-[#92400E] border-amber-200'
      : 'bg-emerald-50 text-[#166534] border-emerald-200';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 text-[11px] font-bold rounded-sm border whitespace-nowrap ${style}`}
    >
      {status}
    </span>
  );
}

export function NationalMonitoringToolView({
  rows,
  canEdit,
  hideOperationsKpis = false,
  roleScopeLabel,
  departmentTasks = [],
  canEditDepartmentTasks = false,
  onToggleTask,
  onSaveRows,
  onRestoreDefaultSeed,
  onClearAll,
  onSelectSku,
  recentActivity = [],
  sseConnected = false,
  importStatusLabel = null,
  isAdmin = false,
}: NationalMonitoringToolViewProps) {
  const [columnGroup, setColumnGroup] = useState<ColumnGroupView>('ALL');
  const [filters, setFilters] = useState<NationalMonitoringFilters>(DEFAULT_MONITORING_FILTERS);
  const [sortCriteria, setSortCriteria] = useState<SortCriterion<MonitoringSortKey>[]>([
    { key: 'sNo', direction: 'asc' },
  ]);
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const [sandboxRowId, setSandboxRowId] = useState<string>(rows[0]?.id ?? '');
  const [sandboxDosInput, setSandboxDosInput] = useState<number>(rows[0]?.dosDays ?? 0);
  const [sandboxSohInput, setSandboxSohInput] = useState<number>(rows[0]?.nationalStock ?? 0);

  // Edit / Add Item Modal state
  const [editorState, setEditorState] = useState<{
    open: boolean;
    isNew: boolean;
    draft: NationalMonitoringRow;
    useAutoAvg: boolean;
  } | null>(null);

  // CSV Import / Export Modal state
  const [csvModalOpen, setCsvModalOpen] = useState(false);
  const [csvPasteText, setCsvPasteText] = useState('');
  const [csvFileName, setCsvFileName] = useState('');

  const recomputedRows = useMemo(
    () => rows.map((r, idx) => recomputeMonitoringRow({ ...r, sNo: idx + 1 })),
    [rows]
  );

  const filteredRows = useMemo(
    () => filterNationalMonitoringRows(recomputedRows, filters),
    [recomputedRows, filters]
  );

  const sortedRows = useMemo(
    () => sortNationalMonitoringRows(filteredRows, sortCriteria),
    [filteredRows, sortCriteria]
  );

  const summaryStats = useMemo(() => {
    const highRisk = recomputedRows.filter((r) => r.riskStatus === 'HIGH RISK').length;
    const mediumRisk = recomputedRows.filter((r) => r.riskStatus === 'MEDIUM RISK').length;
    const lowRisk = recomputedRows.filter((r) => r.riskStatus === 'LOW RISK').length;
    const activePipeline = recomputedRows.filter((r) => r.pipelineQuantity > 0).length;
    const dosAffected = recomputedRows.filter((r) => r.dosDays > 0).length;
    const totalNationalUnits = recomputedRows.reduce((acc, r) => acc + r.nationalStock, 0);
    return {
      totalItems: recomputedRows.length,
      highRisk,
      mediumRisk,
      lowRisk,
      activePipeline,
      dosAffected,
      totalNationalUnits,
    };
  }, [recomputedRows]);

  const aItemStockoutSummary = useMemo(
    () => computeAItemStockoutSummary(recomputedRows),
    [recomputedRows]
  );

  const sandboxSelectedRow = useMemo(
    () => recomputedRows.find((r) => r.id === sandboxRowId) ?? recomputedRows[0] ?? null,
    [recomputedRows, sandboxRowId]
  );

  const sandboxPreview = useMemo(() => {
    if (!sandboxSelectedRow) return null;
    const janSepSum = computeJanToSepSum(sandboxSelectedRow.monthlySales);
    const adAmc = computeAdAmc(sandboxSelectedRow.monthlySales, sandboxDosInput);
    const outDate = computeProjectedOutOfStockDate(
      sandboxSohInput,
      adAmc,
      sandboxSelectedRow.averageSales
    );
    const activeDays = Math.max(1, MONITORING_WORKING_DAYS_BASE - sandboxDosInput);
    return {
      janSepSum,
      activeDays,
      adAmc,
      outDate,
    };
  }, [sandboxSelectedRow, sandboxDosInput, sandboxSohInput]);

  const csvPreview = useMemo(() => {
    if (!csvPasteText.trim()) return null;
    return parseNationalMonitoringCsv(csvPasteText, recomputedRows);
  }, [csvPasteText, recomputedRows]);

  const handleSortClick = (key: MonitoringSortKey, e: MouseEvent) => {
    setSortCriteria((prev) => toggleMultiSortCriterion(prev, key, e.shiftKey));
  };

  const renderSortIcon = (key: MonitoringSortKey) => {
    const idx = sortCriteria.findIndex((c) => c.key === key);
    if (idx === -1) return <ArrowUpDown className="w-3 h-3 text-slate-400 shrink-0" />;
    const dir = sortCriteria[idx].direction;
    return (
      <span className="inline-flex items-center gap-0.5 text-[#0E4D6B]">
        {dir === 'asc' ? <ArrowUp className="w-3 h-3" /> : <ArrowDown className="w-3 h-3" />}
        {sortCriteria.length > 1 && <span className="text-[9px] font-mono">{idx + 1}</span>}
      </span>
    );
  };

  const openEditorForRow = (row: NationalMonitoringRow | null) => {
    if (!canEdit) return;
    if (!row) {
      setEditorState({
        open: true,
        isNew: true,
        draft: createBlankRow(recomputedRows.length + 1),
        useAutoAvg: true,
      });
    } else {
      setEditorState({
        open: true,
        isNew: false,
        draft: recomputeMonitoringRow(row),
        useAutoAvg: !(typeof row.averageSalesOverride === 'number' && row.averageSalesOverride > 0),
      });
    }
  };

  const handleSaveEditor = () => {
    if (!editorState || !canEdit) return;
    const trimmedName = editorState.draft.itemName.trim();
    if (!trimmedName) return;

    const prepared = recomputeMonitoringRow({
      ...editorState.draft,
      itemName: trimmedName,
      id: editorState.isNew
        ? slugifyMonitoringId(trimmedName) || `item-${Date.now()}`
        : editorState.draft.id,
      averageSalesOverride: editorState.useAutoAvg
        ? null
        : editorState.draft.averageSalesOverride ?? editorState.draft.averageSales,
    });

    const exists = recomputedRows.some((r) => r.id === prepared.id);
    const nextRows = exists
      ? recomputedRows.map((r) => (r.id === prepared.id ? prepared : r))
      : [...recomputedRows, prepared];

    onSaveRows(
      nextRows.map((r, idx) => ({ ...r, sNo: idx + 1 })),
      `${exists ? 'Updated' : 'Added'} ${prepared.itemName} (Total MOS ${prepared.totalMos.toFixed(2)}m · ${prepared.riskStatus})`
    );
    setEditorState(null);
  };

  const handleDeleteRow = (row: NationalMonitoringRow) => {
    if (!canEdit) return;
    const nextRows = recomputedRows
      .filter((r) => r.id !== row.id)
      .map((r, idx) => ({ ...r, sNo: idx + 1 }));
    onSaveRows(nextRows, `Removed ${row.itemName} from monitoring ledger`);
  };

  const handleCsvFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCsvFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvPasteText(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleApplyCsvImport = () => {
    if (!canEdit || !csvPreview || csvPreview.errors.length > 0) return;
    onSaveRows(
      csvPreview.rows,
      `Imported ${csvFileName || 'Monitoring CSV'} (${csvPreview.updatedCount} updated, ${csvPreview.addedCount} added)`
    );
    setCsvModalOpen(false);
    setCsvPasteText('');
    setCsvFileName('');
  };

  const showSoh = columnGroup === 'ALL' || columnGroup === 'SOH';
  const showSales = columnGroup === 'ALL' || columnGroup === 'SALES';
  const showPipeline = columnGroup === 'ALL' || columnGroup === 'PIPELINE';

  const hasActiveFilters =
    filters.search !== '' ||
    filters.riskStatus !== 'ALL' ||
    filters.abcClass !== 'ALL' ||
    filters.pipelineFilter !== 'ALL' ||
    filters.dosFilter !== 'ALL';

  const activeEditorPreview = editorState ? recomputeMonitoringRow(editorState.draft) : null;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="bg-[#C81E24] text-white px-6 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="max-w-3xl">
            {isAdmin && (
              <div className="flex flex-wrap items-center gap-2 text-xs text-red-100 font-medium">
                <span>DKT Ethiopia · National Supply Chain Control Tower</span>
                {roleScopeLabel && (
                  <span className="px-2 py-0.5 rounded-sm bg-white/15 text-white font-semibold">
                    {roleScopeLabel}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-sm bg-white/10 font-mono text-[11px]">
                  <Radio className={`w-3 h-3 ${sseConnected ? 'text-emerald-300' : 'text-red-200'}`} />
                  {sseConnected ? 'Live Team Sync' : 'Local Mode'}
                </span>
              </div>
            )}
            <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight mt-1">
              DKT Ethiopia – National Stock Status and Pipeline Monitoring Tool
            </h1>
            {isAdmin && (
              <p className="text-xs sm:text-sm text-red-100/95 mt-1">
                Consolidated 8-hub Stock on Hand (incl. DKT Central Warehouse), Jan–Nov 2026 Aggregated Sales, Days Out of Stock (DOS), AD AMC = ((SUM(Jan–Sep)) / (155 − DOS)) × 22, Procurement Lead Time, MOS, Pipeline &amp; Min–Max Risk Mitigation.
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() =>
                downloadCsvFile(
                  `DKT_National_Stock_Pipeline_Monitoring_${new Date().toISOString().slice(0, 10)}.csv`,
                  exportNationalMonitoringCsv(recomputedRows)
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#9E1419] bg-white hover:bg-red-50 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>

            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => setCsvModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import CSV
                </button>
                <button
                  type="button"
                  onClick={() => openEditorForRow(null)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#7F1D1D] hover:bg-[#5E1414] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Product
                </button>
                <button
                  type="button"
                  onClick={onRestoreDefaultSeed}
                  title="Restore the attached Nov 2026 National Stock & Pipeline CSV dataset"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-red-100 bg-white/10 hover:bg-white/20 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Load Attached CSV
                </button>
              </>
            )}
          </div>
        </div>

        {/* 4 Summary Metrics */}
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">Tracked Products &amp; National SOH</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
              {summaryStats.totalItems} SKUs
            </p>
            <p className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
              {summaryStats.totalNationalUnits.toLocaleString('en-US')} total units across 8 hubs
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">HIGH RISK (Total MOS &lt; Min)</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#B91C1C] mt-1">
              {summaryStats.highRisk}
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              Urgent replenishment / stockout risk
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">MEDIUM RISK (Total MOS &gt; Max)</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#B45309] mt-1">
              {summaryStats.mediumRisk}
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              Above 12m max ceiling · defer new POs
            </p>
          </div>
          <div className="p-4">
            <p className="text-xs font-medium text-slate-500">LOW RISK (Optimal) &amp; Pipeline</p>
            <p className="font-mono tabular-nums text-2xl font-bold text-[#15803D] mt-1">
              {summaryStats.lowRisk} <span className="text-sm font-normal text-slate-500">Optimal</span>
            </p>
            <p className="text-xs text-slate-600 mt-0.5">
              {summaryStats.activePipeline} incoming POs · {summaryStats.dosAffected} DOS-adjusted
            </p>
          </div>
        </div>

        {/* AD AMC & DOS Formula Bar */}
        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-700">
            {isAdmin && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#0E4D6B]">
                <Calculator className="w-3.5 h-3.5" />
                Active Formulas:
              </span>
            )}
            <code className="px-2 py-0.5 bg-white border border-slate-200 rounded font-mono text-[11px] text-slate-800">
              AD AMC = ((SUM(Jan–Sep)) / (155 − DOS)) × 22
            </code>
            <code className="px-2 py-0.5 bg-white border border-slate-200 rounded font-mono text-[11px] text-slate-800">
              Total MOS = National MOS + Pipeline MOS
            </code>
            {isAdmin && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-white border border-sky-200 rounded font-mono text-[11px] text-[#0E4D6B] font-semibold">
                Auto K1 (DOS &gt; 0d): {aItemStockoutSummary.formattedDaysActual} (Target: 0 Days) · 3 A-Item ≥6m: {aItemStockoutSummary.formulaExpression}
              </span>
            )}
            {isAdmin && importStatusLabel && (
              <span className="text-slate-500">· Last sync: {importStatusLabel}</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!sandboxOpen && sandboxSelectedRow) {
                  setSandboxRowId(sandboxSelectedRow.id);
                  setSandboxDosInput(sandboxSelectedRow.dosDays);
                  setSandboxSohInput(sandboxSelectedRow.nationalStock);
                }
                setSandboxOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0E4D6B] bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <Calculator className="w-3.5 h-3.5" />
              {sandboxOpen ? 'Hide DOS & AD AMC Calculator' : 'DOS & AD AMC Calculator'}
            </button>
            {canEdit && recomputedRows.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#991B1B] bg-white border border-red-200 hover:bg-red-50 rounded-md cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
          </div>
        </div>

        {/* Interactive DOS & AD AMC Calculator Sandbox */}
        {sandboxOpen && sandboxSelectedRow && sandboxPreview && (
          <div className="bg-sky-50/60 border-t border-sky-200 px-6 py-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Inspect Product
                </label>
                <select
                  value={sandboxSelectedRow.id}
                  onChange={(e) => {
                    const found = recomputedRows.find((r) => r.id === e.target.value);
                    setSandboxRowId(e.target.value);
                    if (found) {
                      setSandboxDosInput(found.dosDays);
                      setSandboxSohInput(found.nationalStock);
                    }
                  }}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                >
                  {recomputedRows.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.sNo}. {r.itemName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  DOS (Days Out of Stock · AA)
                </label>
                <input
                  type="number"
                  min={0}
                  max={154}
                  value={sandboxDosInput}
                  onChange={(e) => setSandboxDosInput(Math.max(0, Math.min(154, Number(e.target.value) || 0)))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  National Stock On Hand
                </label>
                <input
                  type="number"
                  min={0}
                  value={sandboxSohInput}
                  onChange={(e) => setSandboxSohInput(Math.max(0, Number(e.target.value) || 0))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded-md"
                />
              </div>
              <div className="bg-white border border-sky-200 rounded-md px-3 py-2 grid grid-cols-2 gap-2">
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
                    Computed AD AMC
                  </p>
                  <p className="font-mono font-bold text-sm text-[#0E4D6B] tabular-nums">
                    {sandboxPreview.adAmc.toLocaleString('en-US')}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
                    Est. Out-of-Stock Date
                  </p>
                  <p className="font-mono font-bold text-sm text-[#C81E24] tabular-nums">
                    {sandboxPreview.outDate}
                  </p>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-slate-600 font-mono">
              Step check: SUM(Jan–Sep) = {sandboxPreview.janSepSum.toLocaleString('en-US')} ÷ (155 − {sandboxDosInput} = {sandboxPreview.activeDays} active days) × {MONITORING_WORKING_DAYS_MONTH} = {sandboxPreview.adAmc.toLocaleString('en-US')} units/month
            </p>
          </div>
        )}
      </section>

      {/* Filter Toolbar & Column Group Switcher */}
      <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          {/* Column View Switcher */}
          <div
            role="group"
            aria-label="Spreadsheet column groups"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md w-fit"
          >
            {(
              [
                ['ALL', 'All Columns (Full Sheet)'],
                ['SOH', '8-Hub Stock on Hand'],
                ['SALES', 'Sales, DOS & AD AMC'],
                ['PIPELINE', 'MOS, Pipeline & Mitigation'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setColumnGroup(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                  columnGroup === id
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-500 font-mono">
              Showing {sortedRows.length} of {recomputedRows.length} products
            </span>
            <span className="text-slate-400">· Click header to sort (Shift+Click for multi-sort)</span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => setFilters(DEFAULT_MONITORING_FILTERS)}
                className="text-[#0E4D6B] font-semibold hover:underline cursor-pointer"
              >
                Reset filters
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
              placeholder="Search item, supplier, country, pipeline status, mitigation..."
              className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#0E4D6B]/30"
            />
          </div>

          <select
            aria-label="Filter by Risk Status"
            value={filters.riskStatus}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                riskStatus: e.target.value as NationalMonitoringFilters['riskStatus'],
              }))
            }
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">All Risk Levels</option>
            <option value="HIGH RISK">HIGH RISK (&lt; Min MOS)</option>
            <option value="MEDIUM RISK">MEDIUM RISK (&gt; Max MOS)</option>
            <option value="LOW RISK">LOW RISK (Optimal)</option>
          </select>

          <select
            aria-label="Filter by ABC Class"
            value={filters.abcClass}
            onChange={(e) =>
              setFilters((f) => ({
                ...f,
                abcClass: e.target.value as NationalMonitoringFilters['abcClass'],
              }))
            }
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
          >
            <option value="ALL">All ABC Classes</option>
            <option value="A">Class A (Vital)</option>
            <option value="B">Class B</option>
            <option value="C">Class C</option>
          </select>

          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Filter by Pipeline"
              value={filters.pipelineFilter}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  pipelineFilter: e.target.value as NationalMonitoringFilters['pipelineFilter'],
                }))
              }
              className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="ALL">All Pipeline</option>
              <option value="WITH_PIPELINE">Active PO</option>
              <option value="NO_PIPELINE">No Pipeline</option>
            </select>
            <select
              aria-label="Filter by DOS"
              value={filters.dosFilter}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  dosFilter: e.target.value as NationalMonitoringFilters['dosFilter'],
                }))
              }
              className="px-2 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
            >
              <option value="ALL">All DOS</option>
              <option value="WITH_DOS">DOS &gt; 0d</option>
            </select>
          </div>
        </div>
      </section>

      {/* Main Grouped-Header Spreadsheet Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        {sortedRows.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <FileSpreadsheet className="w-8 h-8 text-slate-400 mx-auto" />
            <p className="text-sm font-semibold text-slate-800">
              No matching monitoring items found
            </p>
            <p className="text-xs text-slate-500">
              {recomputedRows.length === 0
                ? 'Import the DKT National Stock & Pipeline CSV or add a product row to begin tracking.'
                : 'Clear your active search or risk filters to inspect all tracked items.'}
            </p>
            {canEdit && recomputedRows.length === 0 && (
              <div className="flex justify-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={onRestoreDefaultSeed}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#0E4D6B] rounded-md cursor-pointer"
                >
                  Load Attached Nov 2026 CSV (13 Items)
                </button>
                <button
                  type="button"
                  onClick={() => openEditorForRow(null)}
                  className="px-3.5 py-2 text-xs font-semibold text-[#0E4D6B] bg-sky-50 border border-sky-200 rounded-md cursor-pointer"
                >
                  Add Product Manually
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-xs">
              <thead>
                {/* Row 1: Grouped Header Strip (DKT Red Theme) */}
                <tr className="bg-[#7F1D1D] text-white text-[11px] font-semibold">
                  <th
                    rowSpan={2}
                    onClick={(e) => handleSortClick('sNo', e)}
                    className="sticky left-0 z-20 bg-[#7F1D1D] px-2.5 py-2 text-center border-b border-r border-red-900 cursor-pointer whitespace-nowrap min-w-[44px]"
                  >
                    <span className="inline-flex items-center gap-1">
                      S.No {renderSortIcon('sNo')}
                    </span>
                  </th>
                  <th
                    rowSpan={2}
                    onClick={(e) => handleSortClick('itemName', e)}
                    className="sticky left-[44px] z-20 bg-[#7F1D1D] px-3 py-2 text-left border-b border-r border-red-900 cursor-pointer min-w-[205px]"
                  >
                    <span className="inline-flex items-center gap-1">
                      Items list {renderSortIcon('itemName')}
                    </span>
                  </th>
                  <th
                    rowSpan={2}
                    className="px-2.5 py-2 text-center border-b border-r border-red-900 whitespace-nowrap"
                  >
                    Unit
                  </th>
                  <th
                    rowSpan={2}
                    onClick={(e) => handleSortClick('abcClass', e)}
                    className="px-2 py-2 text-center border-b border-r border-red-900 cursor-pointer whitespace-nowrap"
                  >
                    <span className="inline-flex items-center gap-1">
                      ABC {renderSortIcon('abcClass')}
                    </span>
                  </th>

                  {showSoh && (
                    <th
                      colSpan={10}
                      className="px-3 py-1.5 text-center bg-[#C81E24] border-b border-r border-red-900 uppercase tracking-wider"
                    >
                      Stock on Hand (8 Hubs + National + Expiry)
                    </th>
                  )}

                  {showSales && (
                    <th
                      colSpan={15}
                      className="px-3 py-1.5 text-center bg-[#9E1419] border-b border-r border-red-900 uppercase tracking-wider"
                    >
                      Aggregated Sales Report · DOS · AD AMC · Out-of-Stock Date
                    </th>
                  )}

                  {showPipeline && (
                    <>
                      <th
                        rowSpan={2}
                        onClick={(e) => handleSortClick('centralMos', e)}
                        className="px-2.5 py-2 text-right bg-[#991B1B] border-b border-r border-red-900 cursor-pointer whitespace-nowrap"
                      >
                        <span className="inline-flex items-center justify-end gap-1">
                          Central MOS {renderSortIcon('centralMos')}
                        </span>
                      </th>
                      <th
                        rowSpan={2}
                        onClick={(e) => handleSortClick('nationalMos', e)}
                        className="px-2.5 py-2 text-right bg-[#991B1B] border-b border-r border-red-900 cursor-pointer whitespace-nowrap"
                      >
                        <span className="inline-flex items-center justify-end gap-1">
                          National MOS {renderSortIcon('nationalMos')}
                        </span>
                      </th>
                      <th
                        colSpan={7}
                        className="px-3 py-1.5 text-center bg-[#B91C1C] border-b border-r border-red-900 uppercase tracking-wider"
                      >
                        Pipeline &amp; Procurement Lead Time
                      </th>
                      <th
                        rowSpan={2}
                        onClick={(e) => handleSortClick('totalMos', e)}
                        className="px-2.5 py-2 text-right bg-[#991B1B] border-b border-r border-red-900 cursor-pointer whitespace-nowrap"
                      >
                        <span className="inline-flex items-center justify-end gap-1">
                          Total MOS {renderSortIcon('totalMos')}
                        </span>
                      </th>
                      <th
                        colSpan={3}
                        className="px-3 py-1.5 text-center bg-[#9E1419] border-b border-r border-red-900 uppercase tracking-wider"
                      >
                        The Min–Max &amp; Risk Logic
                      </th>
                      <th
                        rowSpan={2}
                        className="px-2.5 py-2 text-left bg-[#991B1B] border-b border-r border-red-900 min-w-[130px]"
                      >
                        Supplier (Manufacturer)
                      </th>
                      <th
                        rowSpan={2}
                        className="px-2.5 py-2 text-left bg-[#991B1B] border-b border-r border-red-900 whitespace-nowrap"
                      >
                        Country of Origin
                      </th>
                      <th
                        rowSpan={2}
                        className="px-2.5 py-2 text-left bg-[#991B1B] border-b border-r border-red-900 min-w-[180px]"
                      >
                        Mitigation plan
                      </th>
                      <th
                        rowSpan={2}
                        className="px-2.5 py-2 text-left bg-[#991B1B] border-b border-r border-red-900 min-w-[130px]"
                      >
                        Risk response status
                      </th>
                    </>
                  )}

                  {(canEdit || onSelectSku) && (
                    <th
                      rowSpan={2}
                      className="px-2.5 py-2 text-center bg-[#7F1D1D] border-b border-red-900 whitespace-nowrap"
                    >
                      Actions
                    </th>
                  )}
                </tr>

                {/* Row 2: Sub-Column Headers */}
                <tr className="bg-red-50/90 text-[#7F1D1D] text-[11px] font-semibold">
                  {showSoh && (
                    <>
                      {MONITORING_HUB_FIELDS.map((hub) => (
                        <th
                          key={hub.key}
                          className="px-2.5 py-2 text-right border-b border-r border-slate-200 whitespace-nowrap"
                        >
                          {hub.label}
                        </th>
                      ))}
                      <th
                        onClick={(e) => handleSortClick('nationalStock', e)}
                        className="px-2.5 py-2 text-right bg-sky-50 text-[#0E4D6B] border-b border-r border-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <span className="inline-flex items-center justify-end gap-1">
                          National stock {renderSortIcon('nationalStock')}
                        </span>
                      </th>
                      <th className="px-2.5 py-2 text-center border-b border-r border-slate-200 whitespace-nowrap">
                        Expiry Date
                      </th>
                    </>
                  )}

                  {showSales && (
                    <>
                      {MONITORING_SALES_FIELDS.map((m) => (
                        <th
                          key={m.key}
                          title={m.inAdAmcWindow ? 'Included in SUM(O:W) for AD AMC' : 'Recent month'}
                          className={`px-2 py-2 text-right border-b border-r border-slate-200 whitespace-nowrap ${
                            m.inAdAmcWindow ? 'bg-slate-100' : 'bg-slate-50'
                          }`}
                        >
                          {m.label}
                        </th>
                      ))}
                      <th
                        onClick={(e) => handleSortClick('averageSales', e)}
                        className="px-2.5 py-2 text-right bg-sky-50 text-[#0E4D6B] border-b border-r border-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <span className="inline-flex items-center justify-end gap-1">
                          Average Sales {renderSortIcon('averageSales')}
                        </span>
                      </th>
                      <th
                        onClick={(e) => handleSortClick('dosDays', e)}
                        title="Days Out of Stock (AA)"
                        className="px-2.5 py-2 text-right bg-amber-50 text-[#92400E] border-b border-r border-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <span className="inline-flex items-center justify-end gap-1">
                          DOS {renderSortIcon('dosDays')}
                        </span>
                      </th>
                      <th
                        onClick={(e) => handleSortClick('adAmc', e)}
                        title="Actual Date Average Monthly Consumption = ((SUM(Jan–Sep))/(155 - DOS)) * 22"
                        className="px-2.5 py-2 text-right bg-sky-100 text-[#0E4D6B] border-b border-r border-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <span className="inline-flex items-center justify-end gap-1">
                          AD AMC {renderSortIcon('adAmc')}
                        </span>
                      </th>
                      <th
                        title="Calculated Projected Date Out of Stock based on National Stock & AD AMC"
                        className="px-2.5 py-2 text-center bg-red-50 text-[#991B1B] border-b border-r border-slate-200 whitespace-nowrap"
                      >
                        Est. Out-of-Stock
                      </th>
                    </>
                  )}

                  {showPipeline && (
                    <>
                      <th
                        onClick={(e) => handleSortClick('pipelineQuantity', e)}
                        className="px-2.5 py-2 text-right border-b border-r border-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <span className="inline-flex items-center justify-end gap-1">
                          Quantity {renderSortIcon('pipelineQuantity')}
                        </span>
                      </th>
                      <th className="px-2.5 py-2 text-left border-b border-r border-slate-200 min-w-[160px]">
                        Pipeline status
                      </th>
                      <th className="px-2.5 py-2 text-left border-b border-r border-slate-200 min-w-[140px]">
                        Expected Delivery Date (EDD)
                      </th>
                      <th className="px-2.5 py-2 text-center border-b border-r border-slate-200 whitespace-nowrap">
                        PR Requested Date
                      </th>
                      <th className="px-2.5 py-2 text-center border-b border-r border-slate-200 whitespace-nowrap">
                        DKT Central WH Delivery
                      </th>
                      <th
                        onClick={(e) => handleSortClick('procurementLeadTimeDays', e)}
                        title="Calculated calendar days between Inventory PR Requested Date and Actual Received DKT Central Warehouse Delivery Date"
                        className="px-2.5 py-2 text-right border-b border-r border-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <span className="inline-flex items-center justify-end gap-1">
                          Proc. Lead Time (d) {renderSortIcon('procurementLeadTimeDays')}
                        </span>
                      </th>
                      <th className="px-2.5 py-2 text-right border-b border-r border-slate-200 whitespace-nowrap">
                        Pipeline MOS
                      </th>
                      <th className="px-2 py-2 text-center border-b border-r border-slate-200 whitespace-nowrap">
                        Min
                      </th>
                      <th className="px-2 py-2 text-center border-b border-r border-slate-200 whitespace-nowrap">
                        Max
                      </th>
                      <th
                        onClick={(e) => handleSortClick('riskStatus', e)}
                        className="px-2.5 py-2 text-center border-b border-r border-slate-200 cursor-pointer whitespace-nowrap"
                      >
                        <span className="inline-flex items-center justify-center gap-1">
                          Risk_Status {renderSortIcon('riskStatus')}
                        </span>
                      </th>
                    </>
                  )}
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-200">
                {sortedRows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="sticky left-0 z-10 bg-white px-2.5 py-2 text-center font-mono tabular-nums text-slate-600 border-r border-slate-200">
                      {row.sNo}
                    </td>
                    <td className="sticky left-[44px] z-10 bg-white px-3 py-2 font-semibold text-slate-900 border-r border-slate-200 min-w-[205px]">
                      {onSelectSku ? (
                        <button
                          type="button"
                          onClick={() => onSelectSku(row.id)}
                          className="text-left hover:text-[#0E4D6B] hover:underline cursor-pointer"
                        >
                          {row.itemName}
                        </button>
                      ) : (
                        row.itemName
                      )}
                    </td>
                    <td className="px-2.5 py-2 text-center text-slate-600 border-r border-slate-100 whitespace-nowrap">
                      {row.unit}
                    </td>
                    <td className="px-2 py-2 text-center font-mono font-bold text-slate-700 border-r border-slate-200">
                      {row.abcClass}
                    </td>

                    {showSoh && (
                      <>
                        {MONITORING_HUB_FIELDS.map((hub) => {
                          const val = row.hubs[hub.key];
                          return (
                            <td
                              key={hub.key}
                              className={`px-2.5 py-2 text-right font-mono tabular-nums border-r border-slate-100 whitespace-nowrap ${
                                val === 0 ? 'text-red-500 font-semibold' : 'text-slate-700'
                              }`}
                            >
                              {val.toLocaleString('en-US')}
                            </td>
                          );
                        })}
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums font-bold text-[#0E4D6B] bg-sky-50/40 border-r border-slate-200 whitespace-nowrap">
                          {row.nationalStock.toLocaleString('en-US')}
                        </td>
                        <td className="px-2.5 py-2 text-center font-mono text-slate-600 border-r border-slate-200 whitespace-nowrap">
                          {row.expiryDate || '—'}
                        </td>
                      </>
                    )}

                    {showSales && (
                      <>
                        {MONITORING_SALES_FIELDS.map((m) => (
                          <td
                            key={m.key}
                            className="px-2 py-2 text-right font-mono tabular-nums text-slate-700 border-r border-slate-100 whitespace-nowrap"
                          >
                            {row.monthlySales[m.key].toLocaleString('en-US')}
                          </td>
                        ))}
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 bg-sky-50/40 border-r border-slate-100 whitespace-nowrap">
                          {row.averageSales.toLocaleString('en-US')}
                        </td>
                        <td
                          className={`px-2.5 py-2 text-right font-mono tabular-nums border-r border-slate-100 whitespace-nowrap ${
                            row.dosDays > 0
                              ? 'bg-amber-50/60 font-bold text-[#92400E]'
                              : 'text-slate-400'
                          }`}
                        >
                          {row.dosDays > 0 ? row.dosDays : '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums font-bold text-[#0E4D6B] bg-sky-50/60 border-r border-slate-100 whitespace-nowrap">
                          {row.adAmc.toLocaleString('en-US')}
                        </td>
                        <td className="px-2.5 py-2 text-center font-mono tabular-nums text-[11px] font-semibold text-[#991B1B] bg-red-50/40 border-r border-slate-200 whitespace-nowrap">
                          {row.projectedOutOfStockDate}
                        </td>
                      </>
                    )}

                    {showPipeline && (
                      <>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-800 border-r border-slate-100 whitespace-nowrap">
                          {row.centralMos.toFixed(2)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                          {row.nationalMos.toFixed(2)}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-800 border-r border-slate-100 whitespace-nowrap">
                          {row.pipelineQuantity > 0
                            ? row.pipelineQuantity.toLocaleString('en-US')
                            : '—'}
                        </td>
                        <td className="px-2.5 py-2 text-left text-slate-700 border-r border-slate-100">
                          {row.pipelineStatus || '—'}
                        </td>
                        <td className="px-2.5 py-2 text-left text-slate-700 border-r border-slate-100">
                          {row.edd || '—'}
                        </td>
                        <td className="px-2.5 py-2 text-center font-mono text-slate-700 border-r border-slate-100 whitespace-nowrap">
                          {row.prRequestedDate || '—'}
                        </td>
                        <td className="px-2.5 py-2 text-center font-mono text-slate-700 border-r border-slate-100 whitespace-nowrap">
                          {row.centralWhReceivedDate || '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums font-semibold text-[#9E1419] border-r border-slate-100 whitespace-nowrap">
                          {typeof row.procurementLeadTimeDays === 'number'
                            ? `${row.procurementLeadTimeDays}d`
                            : '—'}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums text-slate-800 border-r border-slate-200 whitespace-nowrap">
                          {row.pipelineQuantity > 0 ? row.pipelineMos.toFixed(2) : '0.00'}
                        </td>
                        <td className="px-2.5 py-2 text-right font-mono tabular-nums font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                          {row.totalMos.toFixed(2)}
                        </td>
                        <td className="px-2 py-2 text-center font-mono tabular-nums text-slate-700 border-r border-slate-100">
                          {row.minMos}
                        </td>
                        <td className="px-2 py-2 text-center font-mono tabular-nums text-slate-700 border-r border-slate-100">
                          {row.maxMos}
                        </td>
                        <td className="px-2.5 py-2 text-center border-r border-slate-200 whitespace-nowrap">
                          <RiskBadge status={row.riskStatus} />
                        </td>
                        <td className="px-2.5 py-2 text-left text-slate-700 border-r border-slate-100">
                          {row.supplier || '—'}
                        </td>
                        <td className="px-2.5 py-2 text-left text-slate-700 border-r border-slate-100 whitespace-nowrap">
                          {row.countryOfOrigin || '—'}
                        </td>
                        <td className="px-2.5 py-2 text-left text-slate-700 border-r border-slate-100">
                          {row.mitigationPlan || '—'}
                        </td>
                        <td className="px-2.5 py-2 text-left text-slate-700 border-r border-slate-200">
                          {row.riskResponseStatus || '—'}
                        </td>
                      </>
                    )}

                    {(canEdit || onSelectSku) && (
                      <td className="px-2.5 py-2 text-center whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditorForRow(row)}
                                aria-label={`Edit ${row.itemName}`}
                                className="p-1 text-slate-600 hover:text-[#0E4D6B] hover:bg-sky-50 rounded cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteRow(row)}
                                aria-label={`Delete ${row.itemName}`}
                                className="p-1 text-slate-500 hover:text-[#C81E24] hover:bg-red-50 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Departmental Tasks & Live Team Feed (Hidden for Department SMT role) */}
      {!hideOperationsKpis && (departmentTasks.length > 0 || recentActivity.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {departmentTasks.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Operational Checklist (Auto-Synced)
                </h2>
                <span className="text-xs font-mono text-slate-500">
                  {departmentTasks.filter((t) => t.completed).length}/{departmentTasks.length} Done
                </span>
              </div>
              <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {departmentTasks.map((task) => (
                  <li key={task.id} className="py-2 flex items-start justify-between gap-3 text-xs">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={task.completed}
                        disabled={!canEditDepartmentTasks}
                        onChange={() => onToggleTask?.(task.id)}
                        className="mt-0.5 rounded border-slate-300 text-[#0E4D6B]"
                      />
                      <div>
                        <p className={task.completed ? 'line-through text-slate-400' : 'text-slate-800 font-medium'}>
                          {task.title}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {task.department} · {task.cadence} · {task.owner}
                        </p>
                      </div>
                    </label>
                    {task.completed && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#16A34A] shrink-0 mt-0.5" />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {recentActivity.length > 0 && (
            <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="font-display text-sm font-bold text-slate-900">
                  Live Team Sync Activity
                </h2>
                <span className="text-xs font-mono text-slate-500">Real-time SSE</span>
              </div>
              <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
                {recentActivity.slice(0, 8).map((act) => (
                  <li key={act.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-700">
                      <strong className="text-slate-900">{act.displayName}</strong> — {act.action}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400 shrink-0">
                      {new Date(act.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {/* Add / Edit Monitoring Row Modal */}
      {editorState?.open && activeEditorPreview && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Edit National Monitoring Product"
        >
          <div className="bg-white rounded-lg border border-slate-200 max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold">
                  {editorState.isNew
                    ? 'Add Product to National Stock & Pipeline Monitoring'
                    : `Edit ${editorState.draft.itemName}`}
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Updates recalculate National Stock, AD AMC, Projected Date Out of Stock, MOS, and Risk_Status automatically.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditorState(null)}
                className="p-1.5 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5 text-xs">
              {/* Live Calculation Preview Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 bg-red-50/60 border border-red-200 rounded-md p-3">
                <div>
                  <p className="text-[10px] uppercase text-slate-500 font-semibold">National Stock</p>
                  <p className="font-mono font-bold text-sm text-[#0E4D6B]">
                    {activeEditorPreview.nationalStock.toLocaleString('en-US')}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500 font-semibold">AD AMC (Formula)</p>
                  <p className="font-mono font-bold text-sm text-[#0E4D6B]">
                    {activeEditorPreview.adAmc.toLocaleString('en-US')}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500 font-semibold">Est. Out-of-Stock</p>
                  <p className="font-mono font-bold text-sm text-[#991B1B]">
                    {activeEditorPreview.projectedOutOfStockDate}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500 font-semibold">Proc. Lead Time</p>
                  <p className="font-mono font-bold text-sm text-[#9E1419]">
                    {typeof activeEditorPreview.procurementLeadTimeDays === 'number'
                      ? `${activeEditorPreview.procurementLeadTimeDays} Days`
                      : '—'}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500 font-semibold">Total MOS</p>
                  <p className="font-mono font-bold text-sm text-slate-900">
                    {activeEditorPreview.totalMos.toFixed(2)}m
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase text-slate-500 font-semibold">Risk_Status</p>
                  <div className="mt-0.5">
                    <RiskBadge status={activeEditorPreview.riskStatus} />
                  </div>
                </div>
              </div>

              {/* Product Identity */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">Items list *</label>
                  <input
                    type="text"
                    value={editorState.draft.itemName}
                    onChange={(e) =>
                      setEditorState((prev) =>
                        prev ? { ...prev, draft: { ...prev.draft, itemName: e.target.value } } : prev
                      )
                    }
                    placeholder="e.g., CHOICE Oc Pills"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Unit</label>
                  <input
                    type="text"
                    value={editorState.draft.unit}
                    onChange={(e) =>
                      setEditorState((prev) =>
                        prev ? { ...prev, draft: { ...prev.draft, unit: e.target.value } } : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">ABC</label>
                    <select
                      value={editorState.draft.abcClass}
                      onChange={(e) =>
                        setEditorState((prev) =>
                          prev
                            ? {
                                ...prev,
                                draft: {
                                  ...prev.draft,
                                  abcClass: e.target.value as 'A' | 'B' | 'C',
                                },
                              }
                            : prev
                        )
                      }
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-md bg-white"
                    >
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="C">C</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Expiry Date</label>
                    <input
                      type="text"
                      value={editorState.draft.expiryDate}
                      onChange={(e) =>
                        setEditorState((prev) =>
                          prev
                            ? { ...prev, draft: { ...prev.draft, expiryDate: e.target.value } }
                            : prev
                        )
                      }
                      placeholder="29-Jan"
                      className="w-full px-2 py-1.5 border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
              </div>

              {/* 8 Hubs SOH */}
              <div>
                <p className="font-semibold text-slate-800 mb-2">
                  Stock on Hand by Hub (Auto-sums to National stock ={' '}
                  {computeNationalStock(editorState.draft.hubs).toLocaleString('en-US')})
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {MONITORING_HUB_FIELDS.map((hub) => (
                    <div key={hub.key}>
                      <label className="block text-[11px] text-slate-600 mb-0.5">{hub.label}</label>
                      <input
                        type="number"
                        min={0}
                        value={editorState.draft.hubs[hub.key]}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setEditorState((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  draft: {
                                    ...prev.draft,
                                    hubs: { ...prev.draft.hubs, [hub.key]: val },
                                  },
                                }
                              : prev
                          );
                        }}
                        className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-md"
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Aggregated Sales & DOS */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold text-slate-800">
                    Aggregated Sales Report (Jan–Sep used in AD AMC) &amp; DOS
                  </p>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editorState.useAutoAvg}
                      onChange={(e) =>
                        setEditorState((prev) =>
                          prev ? { ...prev, useAutoAvg: e.target.checked } : prev
                        )
                      }
                    />
                    Auto-compute Average Sales from 11 months
                  </label>
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {MONITORING_SALES_FIELDS.map((m) => (
                    <div key={m.key}>
                      <label className="block text-[11px] text-slate-600 mb-0.5">{m.label}</label>
                      <input
                        type="number"
                        min={0}
                        value={editorState.draft.monthlySales[m.key]}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setEditorState((prev) => {
                            if (!prev) return prev;
                            const nextSales: NationalMonthlySales = {
                              ...prev.draft.monthlySales,
                              [m.key]: val,
                            };
                            return {
                              ...prev,
                              useAutoAvg: true,
                              draft: {
                                ...prev.draft,
                                monthlySales: nextSales,
                                averageSalesOverride: null,
                              },
                            };
                          });
                        }}
                        className="w-full px-2 py-1 font-mono border border-slate-300 rounded-md"
                      />
                    </div>
                  ))}
                  <div>
                    <label className="block text-[11px] font-semibold text-[#92400E] mb-0.5">
                      DOS (Days AA)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={154}
                      value={editorState.draft.dosDays}
                      onChange={(e) =>
                        setEditorState((prev) =>
                          prev
                            ? {
                                ...prev,
                                draft: {
                                  ...prev.draft,
                                  dosDays: Math.max(0, Math.min(154, Number(e.target.value) || 0)),
                                },
                              }
                            : prev
                        )
                      }
                      className="w-full px-2 py-1 font-mono border border-amber-300 bg-amber-50/50 rounded-md"
                    />
                  </div>
                </div>
                {!editorState.useAutoAvg && (
                  <div className="max-w-xs">
                    <label className="block text-[11px] text-slate-600 mb-0.5">
                      Custom Average Sales Override (Auto:{' '}
                      {computeAverageSalesFromMonths(editorState.draft.monthlySales).toLocaleString(
                        'en-US'
                      )}
                      )
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={
                        editorState.draft.averageSalesOverride ?? editorState.draft.averageSales
                      }
                      onChange={(e) =>
                        setEditorState((prev) =>
                          prev
                            ? {
                                ...prev,
                                draft: {
                                  ...prev.draft,
                                  averageSalesOverride: Math.max(0, Number(e.target.value) || 0),
                                },
                              }
                            : prev
                        )
                      }
                      className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                )}
              </div>

              {/* Pipeline & Min-Max Mitigation */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Pipeline Quantity
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editorState.draft.pipelineQuantity}
                    onChange={(e) =>
                      setEditorState((prev) =>
                        prev
                          ? {
                              ...prev,
                              draft: {
                                ...prev.draft,
                                pipelineQuantity: Math.max(0, Number(e.target.value) || 0),
                              },
                            }
                          : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Pipeline Status</label>
                  <input
                    type="text"
                    value={editorState.draft.pipelineStatus}
                    onChange={(e) =>
                      setEditorState((prev) =>
                        prev
                          ? { ...prev, draft: { ...prev.draft, pipelineStatus: e.target.value } }
                          : prev
                      )
                    }
                    placeholder="Purchase Order Issued"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Expected Delivery Date (EDD)
                  </label>
                  <input
                    type="text"
                    value={editorState.draft.edd}
                    onChange={(e) =>
                      setEditorState((prev) =>
                        prev ? { ...prev, draft: { ...prev.draft, edd: e.target.value } } : prev
                      )
                    }
                    placeholder="25-Jan-27"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Min MOS</label>
                    <input
                      type="number"
                      min={1}
                      max={11}
                      value={editorState.draft.minMos}
                      onChange={(e) =>
                        setEditorState((prev) =>
                          prev
                            ? {
                                ...prev,
                                draft: {
                                  ...prev.draft,
                                  minMos: Math.max(1, Math.min(11, Number(e.target.value) || 6)),
                                },
                              }
                            : prev
                        )
                      }
                      className="w-full px-2 py-1.5 font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Max MOS</label>
                    <input
                      type="number"
                      min={1}
                      max={24}
                      value={editorState.draft.maxMos}
                      onChange={(e) =>
                        setEditorState((prev) =>
                          prev
                            ? {
                                ...prev,
                                draft: {
                                  ...prev.draft,
                                  maxMos: Math.max(1, Number(e.target.value) || 12),
                                },
                              }
                            : prev
                        )
                      }
                      className="w-full px-2 py-1.5 font-mono border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
              </div>

              {/* Procurement Lead Time Calculation (PR Date -> DKT Central WH Delivery Date) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Inventory PR Requested Date
                  </label>
                  <input
                    type="date"
                    value={editorState.draft.prRequestedDate ?? ''}
                    onChange={(e) =>
                      setEditorState((prev) =>
                        prev
                          ? { ...prev, draft: { ...prev.draft, prRequestedDate: e.target.value } }
                          : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-md bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    DKT Central WH Actual Delivery Date
                  </label>
                  <input
                    type="date"
                    value={editorState.draft.centralWhReceivedDate ?? ''}
                    onChange={(e) =>
                      setEditorState((prev) =>
                        prev
                          ? {
                              ...prev,
                              draft: { ...prev.draft, centralWhReceivedDate: e.target.value },
                            }
                          : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded-md bg-white"
                  />
                </div>
                <div className="flex flex-col justify-center bg-white border border-slate-200 rounded-md px-3 py-1.5">
                  <span className="text-[10px] uppercase tracking-wide text-slate-500 font-semibold">
                    Auto Procurement Lead Time
                  </span>
                  <span className="font-mono font-bold text-sm text-[#9E1419]">
                    {typeof activeEditorPreview.procurementLeadTimeDays === 'number'
                      ? `${activeEditorPreview.procurementLeadTimeDays} Days`
                      : 'Enter PR & Delivery dates'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Supplier (Manufacturer)
                  </label>
                  <input
                    type="text"
                    value={editorState.draft.supplier}
                    onChange={(e) =>
                      setEditorState((prev) =>
                        prev
                          ? { ...prev, draft: { ...prev.draft, supplier: e.target.value } }
                          : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Country of Origin
                  </label>
                  <input
                    type="text"
                    value={editorState.draft.countryOfOrigin}
                    onChange={(e) =>
                      setEditorState((prev) =>
                        prev
                          ? { ...prev, draft: { ...prev.draft, countryOfOrigin: e.target.value } }
                          : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Mitigation plan</label>
                  <input
                    type="text"
                    value={editorState.draft.mitigationPlan}
                    onChange={(e) =>
                      setEditorState((prev) =>
                        prev
                          ? { ...prev, draft: { ...prev.draft, mitigationPlan: e.target.value } }
                          : prev
                      )
                    }
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Risk response status
                  </label>
                  <input
                    type="text"
                    value={editorState.draft.riskResponseStatus}
                    onChange={(e) =>
                      setEditorState((prev) =>
                        prev
                          ? {
                              ...prev,
                              draft: { ...prev.draft, riskResponseStatus: e.target.value },
                            }
                          : prev
                      )
                    }
                    placeholder="Open / In Progress / Mitigated"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md"
                  />
                </div>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditorState(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEditor}
                disabled={!editorState.draft.itemName.trim()}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] disabled:opacity-50 rounded-md cursor-pointer"
              >
                Save &amp; Sync Live
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CSV Import / Export Modal */}
      {csvModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Import or Export National Monitoring CSV"
        >
          <div className="bg-white rounded-lg border border-slate-200 max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h2 className="font-display text-base font-bold">
                  Import / Export National Stock Status &amp; Pipeline CSV
                </h2>
                <p className="text-xs text-slate-300 mt-0.5">
                  Matches the standard 42-column 2-row grouped header schema (plus optional cols 43–45 for PR Requested Date, DKT Central WH Delivery Date &amp; Lead Time).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="p-1.5 text-slate-300 hover:text-white rounded cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Choose CSV File
                  <input
                    type="file"
                    accept=".csv,text/csv"
                    onChange={handleCsvFileUpload}
                    className="hidden"
                  />
                </label>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsvFile(
                      'DKT_National_Stock_Pipeline_Template.csv',
                      exportNationalMonitoringTemplateCsv(recomputedRows)
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download CSV Template
                </button>
                <button
                  type="button"
                  onClick={() =>
                    downloadCsvFile(
                      'DKT_National_Stock_Pipeline_Reference_Nov2026.csv',
                      exportNationalMonitoringCsv(INITIAL_NATIONAL_MONITORING_ROWS)
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Reference Nov 2026 CSV
                </button>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Paste CSV Content {csvFileName ? `(${csvFileName})` : ''}
                </label>
                <textarea
                  rows={8}
                  value={csvPasteText}
                  onChange={(e) => setCsvPasteText(e.target.value)}
                  placeholder="Paste the 42-column DKT Ethiopia National Stock & Pipeline CSV here..."
                  className="w-full p-2.5 font-mono text-[11px] border border-slate-300 rounded-md"
                />
              </div>

              {csvPreview && (
                <div
                  className={`p-3 rounded-md border ${
                    csvPreview.errors.length > 0
                      ? 'bg-red-50 border-red-200 text-[#991B1B]'
                      : 'bg-emerald-50 border-emerald-200 text-[#166534]'
                  }`}
                >
                  {csvPreview.errors.length > 0 ? (
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>{csvPreview.errors.join(' ')}</div>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Ready to import: {csvPreview.updatedCount} existing items updated,{' '}
                        {csvPreview.addedCount} new items added ({csvPreview.rows.length} total rows).
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCsvModalOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!csvPreview || csvPreview.errors.length > 0}
                onClick={handleApplyCsvImport}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] disabled:opacity-50 rounded-md cursor-pointer"
              >
                Apply CSV &amp; Sync Live
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
