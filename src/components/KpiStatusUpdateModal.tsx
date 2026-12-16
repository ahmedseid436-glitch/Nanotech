import { useEffect, useState } from 'react';
import { CheckCircle2, FileCheck2, RotateCcw, X } from 'lucide-react';
import type { KpiHistoricalPoint, KpiRecord, KpiStatus } from '../types/dashboard';
import { computeKpiAchievementAndStatus } from '../utils/analytics';
import type { AItemStockoutAutoSummary } from '../utils/nationalMonitoring';
import { StatusText } from './StatusText';
import { AnimatedAchievementBar, AnimatedMetricValue } from './AnimatedAchievementBar';

export interface KpiStatusOverride {
  actualRaw: string;
  target?: string;
  status: KpiStatus;
  approval: KpiRecord['approval'];
  verifiedSourceRef: string;
  historicalPoints: KpiHistoricalPoint[];
  remark: string;
  updatedAt: string;
}

interface KpiStatusUpdateModalProps {
  open: boolean;
  kpis: KpiRecord[];
  initialCode: string | null;
  overrides: Record<string, KpiStatusOverride>;
  aItemSummary?: AItemStockoutAutoSummary;
  onClose: () => void;
  onSave: (code: string, update: KpiStatusOverride) => void;
  onResetKpi: (code: string) => void;
}

const STATUS_OPTIONS: KpiStatus[] = ['On Track', 'Watch', 'At Risk', 'Pending'];
const HISTORICAL_QUARTERS = ['Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026'] as const;

export function KpiStatusUpdateModal({
  open,
  kpis,
  initialCode,
  overrides,
  aItemSummary,
  onClose,
  onSave,
  onResetKpi,
}: KpiStatusUpdateModalProps) {
  const [selectedCode, setSelectedCode] = useState<string>(initialCode ?? kpis[0]?.code ?? 'K1');
  const [actualRaw, setActualRaw] = useState('');
  const [targetInput, setTargetInput] = useState('');
  const [otdOnTimeDeliveries, setOtdOnTimeDeliveries] = useState('');
  const [otdTotalDeliveries, setOtdTotalDeliveries] = useState('');
  const [aItemChecks, setAItemChecks] = useState<{ ec: 0 | 1; condom: 0 | 1; skit: 0 | 1 }>({
    ec: 0,
    condom: 1,
    skit: 0,
  });
  const [status, setStatus] = useState<KpiStatus>('Pending');
  const [autoStatus, setAutoStatus] = useState(true);
  const [approval, setApproval] = useState<KpiRecord['approval']>('Pending Verification');
  const [verifiedSourceRef, setVerifiedSourceRef] = useState('');
  const [quarterValues, setQuarterValues] = useState<Record<string, string>>({
    'Q1 2026': '',
    'Q2 2026': '',
    'Q3 2026': '',
    'Q4 2026': '',
  });
  const [remark, setRemark] = useState('');
  const [error, setError] = useState<string | null>(null);

  const selectedKpi = kpis.find((k) => k.code === selectedCode) ?? kpis[0];

  useEffect(() => {
    if (!open) return;
    const code = initialCode ?? kpis[0]?.code ?? 'K1';
    setSelectedCode(code);
  }, [open, initialCode, kpis]);

  useEffect(() => {
    if (!open || !selectedKpi) return;
    setActualRaw(selectedKpi.actualRaw === 'Pending' ? '' : selectedKpi.actualRaw);
    setTargetInput(selectedKpi.target);
    setOtdOnTimeDeliveries('');
    setOtdTotalDeliveries('');
    if (aItemSummary) {
      const catMap = Object.fromEntries(
        aItemSummary.categories.map((c) => [c.category, c.sixMonthScore])
      );
      setAItemChecks({
        ec: (catMap.EC ?? 0) as 0 | 1,
        condom: (catMap.Condom ?? 1) as 0 | 1,
        skit: (catMap['S-Kit'] ?? 0) as 0 | 1,
      });
    }
    setStatus(selectedKpi.status);
    setApproval(selectedKpi.approval);
    setVerifiedSourceRef(selectedKpi.verifiedSourceRef ?? '');
    const qMap: Record<string, string> = {
      'Q1 2026': '',
      'Q2 2026': '',
      'Q3 2026': '',
      'Q4 2026': '',
    };
    for (const pt of selectedKpi.historicalPoints ?? []) {
      if (pt.period in qMap) {
        qMap[pt.period] = pt.actualRaw;
      }
    }
    setQuarterValues(qMap);
    setRemark(selectedKpi.remark);
    setAutoStatus(true);
    setError(null);
  }, [open, selectedKpi?.code]);

  if (!open || !selectedKpi) return null;

  const effectiveTarget = targetInput.trim() || selectedKpi.target;
  const computedPreview = computeKpiAchievementAndStatus(
    selectedKpi.code,
    actualRaw,
    effectiveTarget
  );
  const effectiveStatus: KpiStatus = autoStatus ? computedPreview.status : status;
  const hasOverride = Boolean(overrides[selectedKpi.code]);

  const handleActualChange = (nextVal: string) => {
    setActualRaw(nextVal);
    setError(null);
    if (autoStatus) {
      const nextEval = computeKpiAchievementAndStatus(
        selectedKpi.code,
        nextVal,
        effectiveTarget
      );
      setStatus(nextEval.status);
    }
  };

  const handleTargetChange = (nextTarget: string) => {
    setTargetInput(nextTarget);
    setError(null);
    if (autoStatus) {
      const nextEval = computeKpiAchievementAndStatus(
        selectedKpi.code,
        actualRaw,
        nextTarget.trim() || selectedKpi.target
      );
      setStatus(nextEval.status);
    }
  };

  const monthlyOtdOnTime = Number(otdOnTimeDeliveries);
  const monthlyOtdTotal = Number(otdTotalDeliveries);
  const computedMonthlyOtdPct =
    otdOnTimeDeliveries.trim() !== '' &&
    otdTotalDeliveries.trim() !== '' &&
    Number.isFinite(monthlyOtdOnTime) &&
    Number.isFinite(monthlyOtdTotal) &&
    monthlyOtdTotal > 0 &&
    monthlyOtdOnTime >= 0
      ? Math.min(100, (monthlyOtdOnTime / monthlyOtdTotal) * 100)
      : null;

  const handleSelectStatus = (nextStatus: KpiStatus) => {
    setAutoStatus(false);
    setStatus(nextStatus);
    setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedActual = actualRaw.trim();
    const trimmedSource = verifiedSourceRef.trim();
    const trimmedTarget = targetInput.trim() || selectedKpi.target;

    if (!trimmedActual && effectiveStatus !== 'Pending') {
      setError('Enter a YTD 2026 actual value (e.g. 92%, 28 Days, 1hr up to 2hrs) or select Pending.');
      return;
    }

    if ((trimmedActual && effectiveStatus !== 'Pending') && !trimmedSource) {
      setError('Specify a verifiable data source or sheet reference (e.g., SAP B1 Ledger / Tracking Sheet) to validate YTD 2026 performance.');
      return;
    }

    const historicalPoints: KpiHistoricalPoint[] = HISTORICAL_QUARTERS.map<KpiHistoricalPoint | null>((q) => {
      const raw = (quarterValues[q] ?? '').trim();
      if (!raw) return null;
      const evalQ = computeKpiAchievementAndStatus(selectedKpi.code, raw, trimmedTarget);
      return {
        period: q,
        actualRaw: raw,
        achievementPct: evalQ.achievementPct,
        targetRaw: trimmedTarget,
        sourceRef: trimmedSource || selectedKpi.dataSource,
      };
    }).filter((pt): pt is KpiHistoricalPoint => pt !== null);

    if (trimmedActual && effectiveStatus !== 'Pending') {
      historicalPoints.push({
        period: 'YTD 2026',
        actualRaw: trimmedActual,
        achievementPct: computedPreview.achievementPct,
        targetRaw: trimmedTarget,
        sourceRef: trimmedSource || selectedKpi.dataSource,
      });
    }

    onSave(selectedKpi.code, {
      actualRaw: trimmedActual || 'Pending',
      target: trimmedTarget,
      status: effectiveStatus,
      approval,
      verifiedSourceRef: trimmedSource,
      historicalPoints,
      remark: remark.trim() || selectedKpi.remark,
      updatedAt: new Date().toISOString(),
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Update YTD 2026 KPI & Verifiable Source"
    >
      <div className="bg-white border border-slate-200 rounded-lg shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              Update YTD 2026 KPI &amp; Verifiable Source (K1–K20)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Verified entries update Executive Overview cards, Historical &amp; Quarterly Forecasts, Alerts, and SMT PowerPoint exports.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close update KPI status modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-4 text-xs">
          {/* KPI Picker */}
          <div className="space-y-1.5">
            <label htmlFor="kpi-status-select" className="block font-semibold text-slate-700">
              Select KPI Indicator
            </label>
            <select
              id="kpi-status-select"
              value={selectedKpi.code}
              onChange={(e) => setSelectedCode(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900 font-medium focus:outline-none focus:border-[#0E4D6B]"
            >
              {kpis.map((k) => (
                <option key={k.code} value={k.code}>
                  {k.code} · {k.name} ({k.department})
                </option>
              ))}
            </select>
          </div>

          {/* KPI Context Summary */}
          <div className="bg-slate-50 border border-slate-200 rounded-md p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div>
              <p className="text-[11px] text-slate-500">Function &amp; Cadence</p>
              <p className="font-semibold text-slate-900 mt-0.5">{selectedKpi.department}</p>
              <p className="text-[11px] text-slate-500">
                {selectedKpi.type} · {selectedKpi.frequency}
              </p>
            </div>
            <div>
              <label htmlFor="kpi-sla-target-input" className="block text-[11px] text-slate-500">
                2027 SLA Target (Editable)
              </label>
              <input
                id="kpi-sla-target-input"
                type="text"
                value={targetInput}
                onChange={(e) => handleTargetChange(e.target.value)}
                placeholder={selectedKpi.target}
                className="mt-1 w-full px-2 py-1 border border-slate-300 rounded bg-white font-mono font-bold text-[#0E4D6B] focus:outline-none focus:border-[#0E4D6B]"
              />
              <p className="text-[11px] text-slate-500 mt-1">Owner: {selectedKpi.owner}</p>
            </div>
            <div className="col-span-2 sm:col-span-1 space-y-1.5">
              <p className="text-[11px] text-slate-500">Preview Achievement</p>
              <p className="font-mono font-bold text-slate-900">
                <AnimatedMetricValue
                  value={computedPreview.achievementPct}
                  suffix="%"
                  fallback="Pending"
                />
              </p>
              <AnimatedAchievementBar
                percentage={computedPreview.achievementPct}
                status={effectiveStatus}
                updateKey={`${selectedCode}|${actualRaw}|${effectiveTarget}|${effectiveStatus}`}
                ariaLabel="Preview KPI achievement progress"
              />
              <StatusText status={effectiveStatus} className="text-[11px]" />
            </div>
          </div>

          {selectedKpi.code === 'K1' && (
            <div className="bg-sky-50/70 border border-sky-200 rounded-md p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#0E4D6B]">
                    Auto A-Item Stock-out Calculator (EC, Condom &amp; S-Kit)
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Target set in Days (not %) · Auto-derived from National Stock &amp; Pipeline DOS &gt; 0d or 3 A-Item ≥6m rule
                  </p>
                </div>
                {aItemSummary && (
                  <button
                    type="button"
                    onClick={() => {
                      handleActualChange(aItemSummary.formattedDaysActual);
                      if (!verifiedSourceRef.trim()) {
                        setVerifiedSourceRef('National Stock & Pipeline Monitoring (DOS > 0d)');
                      }
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded cursor-pointer"
                  >
                    Apply {aItemSummary.formattedDaysActual} (DOS &gt; 0d)
                  </button>
                )}
              </div>

              {aItemSummary && (
                <div className="bg-white border border-sky-200 rounded p-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-slate-700">
                    Live National Stock &amp; Pipeline (DOS &gt; 0d):{' '}
                    <strong className="font-mono text-slate-900">
                      {aItemSummary.dosPositiveRows.length > 0
                        ? aItemSummary.dosPositiveRows
                            .map((r) => `${r.itemName} (${r.dosDays}d)`)
                            .join(' + ')
                        : '0 items with DOS > 0d'}
                    </strong>
                  </span>
                  <span className="font-mono font-bold text-[#0E4D6B]">
                    Total = {aItemSummary.formattedDaysActual}
                  </span>
                </div>
              )}

              <div className="space-y-2 pt-1 border-t border-sky-200/70">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-slate-700">
                    3 A-Item 6-Month Coverage Check (≥6 month = 1, &lt;6 month = 0)
                  </span>
                  <span className="font-mono font-bold text-[#0E4D6B] text-[11px]">
                    ({aItemChecks.ec} + {aItemChecks.condom} + {aItemChecks.skit}) / 3 × 100 ={' '}
                    {(
                      ((aItemChecks.ec + aItemChecks.condom + aItemChecks.skit) / 3) *
                      100
                    ).toFixed(1)}
                    %
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { key: 'ec', label: 'EC' },
                      { key: 'condom', label: 'Condom' },
                      { key: 'skit', label: 'S-Kit' },
                    ] as const
                  ).map((item) => {
                    const val = aItemChecks[item.key];
                    return (
                      <div
                        key={item.key}
                        className="bg-white border border-slate-200 rounded p-2 flex items-center justify-between gap-1.5"
                      >
                        <span className="font-semibold text-slate-800">{item.label}</span>
                        <div className="inline-flex rounded overflow-hidden border border-slate-300">
                          <button
                            type="button"
                            onClick={() =>
                              setAItemChecks((prev) => ({ ...prev, [item.key]: 1 }))
                            }
                            className={`px-2 py-0.5 text-[10px] font-mono font-bold cursor-pointer ${
                              val === 1
                                ? 'bg-[#16A34A] text-white'
                                : 'bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            1 (≥6m)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setAItemChecks((prev) => ({ ...prev, [item.key]: 0 }))
                            }
                            className={`px-2 py-0.5 text-[10px] font-mono font-bold cursor-pointer ${
                              val === 0
                                ? 'bg-[#C81E24] text-white'
                                : 'bg-white text-slate-600 hover:bg-slate-50'
                            }`}
                          >
                            0 (&lt;6m)
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {selectedKpi.code === 'K3' && (
            <div className="bg-red-50/50 border border-red-200 rounded-md p-3.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#9E1419]">
                    Monthly On-Time Delivery (OTD) Calculator
                  </p>
                  <p className="text-[11px] text-slate-600">
                    Frequency: Monthly · Formula: (Monthly On-Time Deliveries ÷ Total Monthly Scheduled Deliveries) × 100
                  </p>
                </div>
                {computedMonthlyOtdPct !== null && (
                  <button
                    type="button"
                    onClick={() => handleActualChange(`${computedMonthlyOtdPct.toFixed(1)}%`)}
                    className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded cursor-pointer"
                  >
                    Apply {computedMonthlyOtdPct.toFixed(1)}%
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    Monthly On-Time Deliveries
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={otdOnTimeDeliveries}
                    onChange={(e) => setOtdOnTimeDeliveries(e.target.value)}
                    placeholder="e.g., 142"
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded bg-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-600 mb-1">
                    Total Monthly Scheduled Deliveries
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={otdTotalDeliveries}
                    onChange={(e) => setOtdTotalDeliveries(e.target.value)}
                    placeholder="e.g., 150"
                    className="w-full px-2.5 py-1.5 font-mono border border-slate-300 rounded bg-white"
                  />
                </div>
                <div className="bg-white border border-red-200 rounded px-3 py-1.5 flex flex-col justify-center">
                  <span className="text-[10px] uppercase text-slate-500 font-semibold">
                    Monthly OTD %
                  </span>
                  <span className="font-mono font-bold text-sm text-[#9E1419]">
                    {computedMonthlyOtdPct !== null ? `${computedMonthlyOtdPct.toFixed(1)}%` : '—'}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* YTD 2026 Actual Value + Verifiable Data Source */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="kpi-actual-input" className="font-semibold text-slate-700">
                  YTD 2026 Actual Value
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoStatus}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setAutoStatus(checked);
                      if (checked) {
                        setStatus(computedPreview.status);
                      }
                    }}
                    className="rounded border-slate-300 text-[#0E4D6B]"
                  />
                  Auto status
                </label>
              </div>
              <input
                id="kpi-actual-input"
                type="text"
                value={actualRaw}
                onChange={(e) => handleActualChange(e.target.value)}
                placeholder="e.g., 95%, 27 Days, 1.5 hrs, 0 Days"
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-slate-900 focus:outline-none focus:border-[#0E4D6B]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="kpi-source-ref" className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                <FileCheck2 className="w-3.5 h-3.5 text-[#0E4D6B]" />
                Verifiable Data Source / Document Ref
              </label>
              <input
                id="kpi-source-ref"
                type="text"
                value={verifiedSourceRef}
                onChange={(e) => {
                  setVerifiedSourceRef(e.target.value);
                  setError(null);
                }}
                placeholder={`e.g., ${selectedKpi.dataSource} (Dec 2026)`}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#0E4D6B]"
              />
            </div>
          </div>

          {/* 2026 Historical Quarterly Data Points */}
          <div className="space-y-1.5">
            <span className="block font-semibold text-slate-700">
              2026 Quarterly Historical Actuals (Optional — populates Breakdown Chart &amp; Forecasts)
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {HISTORICAL_QUARTERS.map((q) => (
                <div key={q}>
                  <label htmlFor={`hist-${q}`} className="block text-[11px] font-mono text-slate-500 mb-1">
                    {q}
                  </label>
                  <input
                    id={`hist-${q}`}
                    type="text"
                    value={quarterValues[q] ?? ''}
                    onChange={(e) =>
                      setQuarterValues((prev) => ({ ...prev, [q]: e.target.value }))
                    }
                    placeholder="Value"
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md font-mono text-slate-900 focus:outline-none focus:border-[#0E4D6B]"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Explicit Status Selector */}
          <div className="space-y-1.5">
            <span className="block font-semibold text-slate-700">KPI Status</span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-label="Select KPI status">
              {STATUS_OPTIONS.map((opt) => {
                const isSelected = effectiveStatus === opt;
                const activeStyles =
                  opt === 'On Track'
                    ? 'bg-[#16A34A] border-[#16A34A] text-white'
                    : opt === 'Watch'
                    ? 'bg-[#D97706] border-[#D97706] text-white'
                    : opt === 'At Risk'
                    ? 'bg-[#C81E24] border-[#C81E24] text-white'
                    : 'bg-slate-600 border-slate-600 text-white';
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => handleSelectStatus(opt)}
                    aria-pressed={isSelected}
                    className={`px-3 py-2 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                      isSelected
                        ? activeStyles
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Approval Gate */}
          <div className="space-y-1.5">
            <span className="block font-semibold text-slate-700">Verification / Approval Gate</span>
            <div className="grid grid-cols-2 gap-2">
              {(['Verified & Approved', 'Pending Verification'] as const).map((gate) => {
                const active = approval === gate;
                return (
                  <button
                    key={gate}
                    type="button"
                    onClick={() => setApproval(gate)}
                    aria-pressed={active}
                    className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md border text-xs font-medium cursor-pointer ${
                      active
                        ? 'border-[#0E4D6B] bg-[#0E4D6B]/10 text-[#0E4D6B] font-semibold'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    {gate}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Remark */}
          <div className="space-y-1.5">
            <label htmlFor="kpi-remark-input" className="block font-semibold text-slate-700">
              Validation Note / Remediation Plan
            </label>
            <textarea
              id="kpi-remark-input"
              rows={2}
              value={remark}
              onChange={(e) => setRemark(e.target.value)}
              placeholder="Document source verification, YTD 2026 audit notes, or remediation step..."
              className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:border-[#0E4D6B]"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-[#B91C1C]">
              {error}
            </p>
          )}

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              {hasOverride && (
                <button
                  type="button"
                  onClick={() => {
                    onResetKpi(selectedKpi.code);
                    onClose();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Clear {selectedKpi.code} Entry
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md cursor-pointer"
              >
                Save Verified YTD 2026 KPI
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

