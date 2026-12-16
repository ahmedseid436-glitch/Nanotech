import { useMemo, useRef, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Download,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import type {
  DepartmentKey,
  KpiRecord,
  KpiStatus,
  KpiType,
  SortCriterion,
} from '../types/dashboard';
import { StatusText } from './StatusText';
import { AnimatedAchievementBar, AnimatedMetricValue } from './AnimatedAchievementBar';
import { KpiSparkline } from './KpiSparkline';
import { ActiveSortBar, SortableHeaderCell } from './TableSortControls';
import {
  DEFAULT_KPI_FILTERS,
  filterKpiRecords,
  sortKpiRecords,
  toggleMultiSortCriterion,
  type AchievementBandFilter,
  type KpiFilterState,
  type KpiSortKey,
  type SourceVerificationFilter,
} from '../utils/tableFilters';

interface KpiLedgerViewProps {
  kpis: KpiRecord[];
  onToggleApproval: (code: string) => void;
  onOpenBreakdown: (code: string) => void;
  onOpenFormula: (code: string) => void;
  onOpenUpdateStatus: (code: string) => void;
  updatedCodes: string[];
  onUploadCsvText: (csvText: string, fileName: string) => void;
  onResetCsv: () => void;
  onSyncNov2026Ref?: () => void;
  uploadedFileName: string | null;
  readOnly?: boolean;
  canOpenFormula?: boolean;
  isAdmin?: boolean;
}

const KPI_SORT_LABELS: Record<KpiSortKey, string> = {
  code: 'Code',
  name: 'Indicator',
  department: 'Function',
  type: 'Type',
  frequency: 'Frequency',
  target: '2027 Target',
  actualNumeric: 'Actual',
  achievementPct: 'Achievement %',
  trendDeltaPct: '6-Mo Trend',
  status: 'Status',
  approval: 'Approval',
  owner: 'Owner',
};

export function KpiLedgerView({
  kpis,
  onToggleApproval,
  onOpenBreakdown,
  onOpenFormula,
  onOpenUpdateStatus,
  updatedCodes,
  onUploadCsvText,
  onResetCsv,
  onSyncNov2026Ref,
  uploadedFileName,
  readOnly = false,
  canOpenFormula = true,
  isAdmin = false,
}: KpiLedgerViewProps) {
  const [filters, setFilters] = useState<KpiFilterState>(DEFAULT_KPI_FILTERS);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [multiSortEnabled, setMultiSortEnabled] = useState(false);
  const [sortCriteria, setSortCriteria] = useState<SortCriterion<KpiSortKey>[]>([
    { key: 'code', direction: 'asc' },
  ]);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uniqueOwners = useMemo(() => {
    const set = new Set<string>();
    for (const k of kpis) {
      if (k.owner.trim()) set.add(k.owner.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [kpis]);

  const activeAdvancedCount = useMemo(() => {
    let count = 0;
    if (filters.owner !== 'ALL') count += 1;
    if (filters.frequency !== 'ALL') count += 1;
    if (filters.approval !== 'ALL') count += 1;
    if (filters.achievementBand !== 'ALL') count += 1;
    if (filters.sourceFilter !== 'ALL') count += 1;
    return count;
  }, [filters]);

  const filteredAndSorted = useMemo(() => {
    const filtered = filterKpiRecords(kpis, filters);
    return sortKpiRecords(filtered, sortCriteria);
  }, [kpis, filters, sortCriteria]);

  const handleSortColumn = (key: KpiSortKey, additive: boolean) => {
    setSortCriteria((prev) => toggleMultiSortCriterion(prev, key, additive));
  };

  const handleFlipSortDirection = (key: KpiSortKey) => {
    setSortCriteria((prev) =>
      prev.map((c) =>
        c.key === key ? { ...c, direction: c.direction === 'asc' ? 'desc' : 'asc' } : c
      )
    );
  };

  const handleRemoveSort = (key: KpiSortKey) => {
    setSortCriteria((prev) => prev.filter((c) => c.key !== key));
  };

  const handleClearAllFilters = () => {
    setFilters(DEFAULT_KPI_FILTERS);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (readOnly) return;
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setUploadError('Please upload a valid .csv KPI tracking sheet.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      if (!text.includes(',')) {
        setUploadError('The uploaded file does not appear to be comma-separated CSV.');
        return;
      }
      setUploadError(null);
      onUploadCsvText(text, file.name);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportCsv = () => {
    const header =
      'Code,Function,KPI Type,KPI,Frequency,Baseline,Target 2027,YTD 2026 Actual,Achievement %,Status,Approval,Owner,Data Source,Verified Source Ref';
    const rows = filteredAndSorted.map((k) =>
      [
        k.code,
        `"${k.department}"`,
        k.type,
        `"${k.name.replace(/"/g, '""')}"`,
        k.frequency,
        `"${k.baseline}"`,
        `"${k.target}"`,
        `"${k.actualRaw}"`,
        k.achievementPct !== null ? `${k.achievementPct}%` : 'Pending',
        k.status,
        k.approval,
        `"${k.owner}"`,
        `"${k.dataSource}"`,
        `"${(k.verifiedSourceRef ?? '').replace(/"/g, '""')}"`,
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'DKT_Ethiopia_Operations_KPI_Ledger_YTD2026.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-4 border-b border-slate-200">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900">
              Operations KPI YTD 2026 Ledger (K1–K20)
            </h1>
            {isAdmin && (
              <p className="text-xs text-slate-500 mt-0.5">
                Showing {filteredAndSorted.length} of {kpis.length} indicators (10 Corporate K1–K10 · 10 Process K11–K20)
                {uploadedFileName
                  ? ` · Active Sheet: ${uploadedFileName}`
                  : ' · Click any KPI name for Historical Breakdown & Forecasts'}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!readOnly && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="hidden"
                  aria-label="Upload KPI CSV file"
                />
                <button
                  type="button"
                  onClick={() =>
                    onOpenUpdateStatus(filteredAndSorted[0]?.code ?? kpis[0]?.code ?? 'K1')
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#C81E24] rounded-md hover:bg-[#9E1419] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Update KPI Status
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Import KPI CSV
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#0E4D6B] rounded-md hover:bg-[#0A3A52] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Export Filtered CSV
            </button>
            {!readOnly && onSyncNov2026Ref && (
              <button
                type="button"
                onClick={onSyncNov2026Ref}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#0E4D6B] bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Sync Nov 2026 Ref
              </button>
            )}
            {!readOnly && uploadedFileName && (
              <button
                type="button"
                onClick={onResetCsv}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restore Nov 2026 Ref
              </button>
            )}
          </div>
        </div>

        {uploadError && (
          <p role="alert" className="mt-3 text-xs font-medium text-[#B91C1C]">
            {uploadError}
          </p>
        )}

        {/* Primary Search & Filter Toolbar */}
        <div className="mt-4 flex flex-col xl:flex-row gap-3 items-stretch xl:items-center justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <label htmlFor="kpi-ledger-search" className="sr-only">
              Search KPIs by code, indicator name, owner, source, or remark
            </label>
            <input
              id="kpi-ledger-search"
              type="search"
              value={filters.search}
              onChange={(e) => setFilters((prev) => ({ ...prev, search: e.target.value }))}
              placeholder="Search code (K1–K20), indicator, owner, source, remark..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0E4D6B]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by department"
              value={filters.department}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  department: e.target.value as 'ALL' | DepartmentKey,
                }))
              }
              className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
            >
              <option value="ALL">All Functions</option>
              <option value="LOGISTICS & INVENTORY">Logistics &amp; Inventory</option>
              <option value="PROCUREMENT">Procurement</option>
              <option value="REGULATORY AFFAIRS">Regulatory Affairs</option>
              <option value="MIS / IT">MIS / IT</option>
            </select>

            <div className="inline-flex items-center p-0.5 bg-slate-100 rounded-md">
              {(['ALL', 'CORPORATE', 'PROCESS'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setFilters((prev) => ({ ...prev, type: t as 'ALL' | KpiType }))}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-sm whitespace-nowrap cursor-pointer ${
                    filters.type === t
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t === 'ALL' ? 'All Types' : t === 'CORPORATE' ? 'Corporate' : 'Process'}
                </button>
              ))}
            </div>

            <select
              aria-label="Filter by KPI status"
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, status: e.target.value as 'ALL' | KpiStatus }))
              }
              className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-800"
            >
              <option value="ALL">All Statuses</option>
              <option value="On Track">On Track</option>
              <option value="Watch">Watch</option>
              <option value="At Risk">At Risk</option>
              <option value="Pending">Pending</option>
            </select>

            <button
              type="button"
              onClick={() => setAdvancedOpen((prev) => !prev)}
              aria-expanded={advancedOpen}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md border whitespace-nowrap cursor-pointer ${
                advancedOpen || activeAdvancedCount > 0
                  ? 'border-[#0E4D6B] bg-[#0E4D6B]/10 text-[#0E4D6B]'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                Advanced Filters{activeAdvancedCount > 0 ? ` (${activeAdvancedCount})` : ''}
              </span>
            </button>
          </div>
        </div>

        {/* Collapsible Advanced Filters Panel */}
        {advancedOpen && (
          <div className="mt-3 p-3.5 bg-slate-50 border border-slate-200 rounded-md grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Function Owner
              </label>
              <select
                aria-label="Filter by owner"
                value={filters.owner}
                onChange={(e) => setFilters((prev) => ({ ...prev, owner: e.target.value }))}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white text-slate-800"
              >
                <option value="ALL">All Owners</option>
                {uniqueOwners.map((owner) => (
                  <option key={owner} value={owner}>
                    {owner}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Reporting Cadence
              </label>
              <select
                aria-label="Filter by reporting cadence"
                value={filters.frequency}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    frequency: e.target.value as KpiFilterState['frequency'],
                  }))
                }
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white text-slate-800"
              >
                <option value="ALL">All Frequencies</option>
                <option value="Monthly">Monthly</option>
                <option value="Quarterly">Quarterly</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Approval Gate
              </label>
              <select
                aria-label="Filter by approval gate"
                value={filters.approval}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    approval: e.target.value as KpiFilterState['approval'],
                  }))
                }
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white text-slate-800"
              >
                <option value="ALL">All Approval States</option>
                <option value="Verified & Approved">Verified &amp; Approved</option>
                <option value="Pending Verification">Pending Verification</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Achievement Band
              </label>
              <select
                aria-label="Filter by achievement band"
                value={filters.achievementBand}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    achievementBand: e.target.value as AchievementBandFilter,
                  }))
                }
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white text-slate-800"
              >
                <option value="ALL">All Achievement Bands</option>
                <option value="HIGH">≥ 90% (Strong)</option>
                <option value="WATCH">70% – 89% (Watch)</option>
                <option value="CRITICAL">&lt; 70% (Critical)</option>
                <option value="PENDING">Pending Data</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Source Citation
              </label>
              <div className="flex gap-1.5">
                <select
                  aria-label="Filter by source verification"
                  value={filters.sourceFilter}
                  onChange={(e) =>
                    setFilters((prev) => ({
                      ...prev,
                      sourceFilter: e.target.value as SourceVerificationFilter,
                    }))
                  }
                  className="flex-1 min-w-0 px-2.5 py-1.5 border border-slate-300 rounded-sm bg-white text-slate-800"
                >
                  <option value="ALL">All Sources</option>
                  <option value="WITH_SOURCE">Verified Ref Attached</option>
                  <option value="STANDARD">Standard Ref</option>
                </select>
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="px-2.5 py-1.5 font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-sm cursor-pointer shrink-0"
                >
                  Reset
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Active Multi-Column Sort Priority Strip */}
        <div className="mt-3">
          <ActiveSortBar
            criteria={sortCriteria}
            labels={KPI_SORT_LABELS}
            multiSortEnabled={multiSortEnabled}
            onToggleMultiSort={() => setMultiSortEnabled((prev) => !prev)}
            onFlipDirection={handleFlipSortDirection}
            onRemoveCriterion={handleRemoveSort}
            onResetSort={() => setSortCriteria([{ key: 'code', direction: 'asc' }])}
          />
        </div>

        {/* High-Density Multi-Sortable Executive Table */}
        <div className="mt-3 border border-slate-200 rounded-md overflow-x-auto">
          {filteredAndSorted.length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium text-slate-700">
                No KPI indicators match your current filters.
              </p>
              <button
                type="button"
                onClick={handleClearAllFilters}
                className="mt-3 px-4 py-2 text-xs font-medium text-white bg-[#0E4D6B] rounded-md hover:bg-[#0A3A52] cursor-pointer"
              >
                Clear All Filters
              </button>
            </div>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <SortableHeaderCell
                    label="Code"
                    sortKey="code"
                    criteria={sortCriteria}
                    onSort={handleSortColumn}
                    multiSortEnabled={multiSortEnabled}
                    className="w-16"
                  />
                  <SortableHeaderCell
                    label="KPI Indicator"
                    sortKey="name"
                    criteria={sortCriteria}
                    onSort={handleSortColumn}
                    multiSortEnabled={multiSortEnabled}
                    className="min-w-[210px]"
                  />
                  <SortableHeaderCell
                    label="Function"
                    sortKey="department"
                    criteria={sortCriteria}
                    onSort={handleSortColumn}
                    multiSortEnabled={multiSortEnabled}
                  />
                  <SortableHeaderCell
                    label="2027 Target"
                    sortKey="target"
                    criteria={sortCriteria}
                    onSort={handleSortColumn}
                    multiSortEnabled={multiSortEnabled}
                    align="right"
                  />
                  <SortableHeaderCell
                    label="Actual"
                    sortKey="actualNumeric"
                    criteria={sortCriteria}
                    onSort={handleSortColumn}
                    multiSortEnabled={multiSortEnabled}
                    align="right"
                  />
                  <SortableHeaderCell
                    label="Achievement"
                    sortKey="achievementPct"
                    criteria={sortCriteria}
                    onSort={handleSortColumn}
                    multiSortEnabled={multiSortEnabled}
                    className="w-36"
                  />
                  <SortableHeaderCell
                    label="6-Mo Trend"
                    sortKey="trendDeltaPct"
                    criteria={sortCriteria}
                    onSort={handleSortColumn}
                    multiSortEnabled={multiSortEnabled}
                    className="w-28"
                  />
                  <SortableHeaderCell
                    label="Status"
                    sortKey="status"
                    criteria={sortCriteria}
                    onSort={handleSortColumn}
                    multiSortEnabled={multiSortEnabled}
                  />
                  <SortableHeaderCell
                    label="Approval Gate"
                    sortKey="approval"
                    criteria={sortCriteria}
                    onSort={handleSortColumn}
                    multiSortEnabled={multiSortEnabled}
                  />
                  <th className="text-right font-semibold px-3 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredAndSorted.map((kpi) => {
                  const ach = kpi.achievementPct;
                  return (
                    <tr key={kpi.code} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-3 py-3 font-mono font-bold text-[#0E4D6B] align-top">
                        <button
                          type="button"
                          onClick={() => onOpenBreakdown(kpi.code)}
                          className="hover:underline cursor-pointer"
                          title="View historical data & quarterly forecasts"
                        >
                          {kpi.code}
                        </button>
                      </td>
                      <td className="px-3 py-3 align-top">
                        <button
                          type="button"
                          onClick={() => onOpenBreakdown(kpi.code)}
                          className="font-semibold text-slate-900 hover:text-[#0E4D6B] hover:underline text-left cursor-pointer"
                        >
                          {kpi.name}
                        </button>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {kpi.type === 'CORPORATE' ? 'Corporate' : 'Process'} · {kpi.frequency} · Owner: {kpi.owner}
                        </p>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Source:{' '}
                          {kpi.verifiedSourceRef
                            ? `${kpi.verifiedSourceRef} (${kpi.dataSource})`
                            : kpi.dataSource}
                        </p>
                      </td>
                      <td className="px-3 py-3 align-top text-slate-700 font-medium whitespace-nowrap">
                        {kpi.department}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-slate-700 align-top whitespace-nowrap">
                        {!readOnly ? (
                          <button
                            type="button"
                            onClick={() => onOpenUpdateStatus(kpi.code)}
                            title={`Edit 2027 Target SLA for ${kpi.code}`}
                            className="inline-flex items-center gap-1 font-mono text-slate-800 hover:text-[#C81E24] hover:underline cursor-pointer"
                          >
                            <span>{kpi.target}</span>
                            <Pencil className="w-3 h-3 text-slate-400" />
                          </button>
                        ) : (
                          kpi.target
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 align-top whitespace-nowrap">
                        {kpi.actualRaw}
                      </td>
                      <td className="px-3 py-3 align-top">
                        {ach !== null ? (
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between font-mono tabular-nums">
                              <AnimatedMetricValue
                                value={ach}
                                suffix="%"
                                className="font-semibold text-slate-900"
                              />
                            </div>
                            <AnimatedAchievementBar
                              percentage={ach}
                              status={kpi.status}
                              updateKey={`${kpi.actualRaw}|${kpi.status}`}
                              ariaLabel={`${kpi.code} achievement progress`}
                              className="w-28"
                            />
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <span className="font-mono text-slate-400">Pending</span>
                            <AnimatedAchievementBar
                              percentage={null}
                              status="Pending"
                              ariaLabel={`${kpi.code} achievement pending`}
                              className="w-28"
                            />
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-3 align-top">
                        <KpiSparkline
                          series={kpi.trendSeries}
                          status={kpi.status}
                          deltaPct={kpi.trendDeltaPct}
                        />
                      </td>
                      <td className="px-3 py-3 align-top">
                        <div className="space-y-1">
                          <StatusText status={kpi.status} />
                          {updatedCodes.includes(kpi.code) && (
                            <span className="inline-block text-[10px] font-semibold text-[#0E4D6B] bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded-xs">
                              Updated
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 align-top">
                        {readOnly ? (
                          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 whitespace-nowrap">
                            <CheckCircle2
                              className={`w-3.5 h-3.5 ${
                                kpi.approval === 'Verified & Approved'
                                  ? 'text-[#16A34A]'
                                  : 'text-slate-300'
                              }`}
                            />
                            <span>{kpi.approval}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onToggleApproval(kpi.code)}
                            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                            aria-label={`Toggle approval status for ${kpi.code}`}
                          >
                            <CheckCircle2
                              className={`w-3.5 h-3.5 ${
                                kpi.approval === 'Verified & Approved'
                                  ? 'text-[#16A34A]'
                                  : 'text-slate-300'
                              }`}
                            />
                            <span>{kpi.approval}</span>
                          </button>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right align-top">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenBreakdown(kpi.code)}
                            className="text-xs font-semibold text-slate-700 hover:text-[#0E4D6B] hover:underline whitespace-nowrap cursor-pointer"
                          >
                            Details
                          </button>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => onOpenUpdateStatus(kpi.code)}
                              aria-label={`Update status for ${kpi.code} ${kpi.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-sm whitespace-nowrap cursor-pointer"
                            >
                              <Pencil className="w-3 h-3 text-[#0E4D6B]" />
                              Update
                            </button>
                          )}
                          {canOpenFormula && kpi.type === 'CORPORATE' && (
                            <button
                              type="button"
                              onClick={() => onOpenFormula(kpi.code)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E4D6B] hover:underline whitespace-nowrap cursor-pointer"
                            >
                              <Calculator className="w-3.5 h-3.5" />
                              Formula
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
