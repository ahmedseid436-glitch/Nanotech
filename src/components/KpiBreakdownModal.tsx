import { useEffect } from 'react';
import {
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  FileCheck2,
  Pencil,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { KpiRecord } from '../types/dashboard';
import { buildKpiBreakdownDetails } from '../utils/analytics';
import { StatusText } from './StatusText';
import { AnimatedAchievementBar, AnimatedMetricValue } from './AnimatedAchievementBar';

interface KpiBreakdownModalProps {
  kpi: KpiRecord | null;
  canEdit?: boolean;
  canOpenFormula?: boolean;
  onClose: () => void;
  onUpdateKpi?: (code: string) => void;
  onOpenFormula?: (code: string) => void;
}

export function KpiBreakdownModal({
  kpi,
  canEdit = false,
  canOpenFormula = false,
  onClose,
  onUpdateKpi,
  onOpenFormula,
}: KpiBreakdownModalProps) {
  useEffect(() => {
    if (!kpi) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [kpi, onClose]);

  if (!kpi) return null;

  const details = buildKpiBreakdownDetails(kpi);

  const chartSeries = [
    ...details.historicalPoints.map((pt) => ({
      period: pt.period,
      historicalAch: pt.achievementPct,
      forecastAch: null as number | null,
      displayValue: pt.actualRaw,
      kind: 'Historical 2026',
    })),
    ...details.quarterlyForecasts.map((q, idx) => ({
      period: q.quarter,
      historicalAch:
        idx === 0 && details.historicalPoints.length > 0
          ? details.historicalPoints[details.historicalPoints.length - 1].achievementPct
          : null,
      forecastAch: q.projectedAchievementPct,
      displayValue: q.projectedRaw,
      kind: `Forecast (${q.confidence})`,
    })),
  ].filter((pt) => pt.historicalAch !== null || pt.forecastAch !== null);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kpi-breakdown-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#0E4D6B] text-white px-6 py-4 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-sky-100 font-mono">
              {kpi.code} · {kpi.department} · {kpi.type} · {kpi.frequency}
            </p>
            <h2
              id="kpi-breakdown-modal-title"
              className="font-display text-xl font-bold tracking-tight mt-0.5 text-balance"
            >
              {kpi.name}
            </h2>
            <p className="text-xs text-sky-100/90 mt-1">
              Owner: {kpi.owner} · Accountable: {kpi.executiveAccountable}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close KPI breakdown modal"
            className="p-1.5 text-sky-100 hover:text-white rounded-md hover:bg-white/10 cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-xs">
          {/* Top 4-Column Metric Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-md divide-y sm:divide-y-0 sm:divide-x divide-slate-200 bg-slate-50/50">
            <div className="p-4">
              <p className="text-slate-500">YTD 2026 Actual</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                {kpi.actualRaw}
              </p>
              <p className="text-slate-500 mt-1">
                Baseline: {kpi.baseline}
              </p>
            </div>
            <div className="p-4">
              <p className="text-slate-500">Achievement &amp; Status</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                <AnimatedMetricValue
                  value={kpi.achievementPct}
                  suffix="%"
                  fallback="Pending"
                />
              </p>
              <AnimatedAchievementBar
                percentage={kpi.achievementPct}
                status={kpi.status}
                updateKey={`${kpi.code}|${kpi.actualRaw}|${kpi.status}`}
                ariaLabel={`${kpi.code} achievement bar`}
                className="mt-2"
              />
              <div className="mt-1.5">
                <StatusText status={kpi.status} />
              </div>
            </div>
            <div className="p-4">
              <p className="text-slate-500">2027 Target SLA</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#0E4D6B] mt-1">
                {kpi.target}
              </p>
              <p className="text-slate-500 mt-1">
                Q4 2027 Forecast:{' '}
                <strong className="font-mono text-slate-900">
                  {details.quarterlyForecasts[3]?.projectedRaw ?? 'Pending'}
                </strong>
              </p>
            </div>
            <div className="p-4">
              <p className="text-slate-500">Source Verification</p>
              <p className="inline-flex items-center gap-1.5 font-semibold text-slate-900 mt-1.5">
                <CheckCircle2
                  className={`w-4 h-4 shrink-0 ${
                    kpi.approval === 'Verified & Approved' ? 'text-[#16A34A]' : 'text-slate-400'
                  }`}
                />
                <span>{kpi.approval}</span>
              </p>
              <p className="text-slate-500 mt-1 truncate" title={kpi.verifiedSourceRef || kpi.dataSource}>
                {kpi.verifiedSourceRef || kpi.dataSource}
              </p>
            </div>
          </div>

          {/* Historical & Quarterly Forecast Trajectory Chart */}
          <section className="border border-slate-200 rounded-md p-4">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#0E4D6B]" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Historical 2026 Trajectory &amp; 2027 Quarterly Forecast Curve
                </h3>
              </div>
              <div className="flex items-center gap-4 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-0.5 bg-[#0E4D6B] inline-block" aria-hidden="true" />
                  Historical / YTD 2026
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-3 h-0.5 border-b-2 border-dashed border-[#C81E24] inline-block"
                    aria-hidden="true"
                  />
                  Quarterly Forecast (Q1–Q4 2027)
                </span>
              </div>
            </div>

            {chartSeries.length > 0 ? (
              <div className="w-full h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartSeries} margin={{ top: 10, right: 24, left: 4, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                    <XAxis
                      dataKey="period"
                      tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      domain={[0, 105]}
                      ticks={[0, 25, 50, 75, 100]}
                      tickFormatter={(v) => `${v}%`}
                      width={42}
                      tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <ReferenceLine
                      y={100}
                      stroke="#0F172A"
                      strokeDasharray="4 4"
                      strokeWidth={1}
                    />
                    <Tooltip
                      content={({ active, payload, label }) => {
                        if (!active || !payload?.length) return null;
                        const row = payload[0].payload;
                        const pct = row.forecastAch ?? row.historicalAch;
                        return (
                          <div className="bg-white border border-slate-200 rounded-md px-3 py-2 shadow-sm text-xs">
                            <p className="font-mono font-semibold text-slate-900">{label}</p>
                            <p className="text-slate-600 mt-0.5">{row.kind}</p>
                            <p className="font-mono tabular-nums text-slate-900 mt-1">
                              Value: <strong>{row.displayValue}</strong> ·{' '}
                              {pct !== null ? `${pct}% Ach` : 'Pending'}
                            </p>
                          </div>
                        );
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="historicalAch"
                      name="Historical / YTD 2026"
                      stroke="#0E4D6B"
                      strokeWidth={2.5}
                      connectNulls={false}
                      dot={{ r: 4, fill: '#FFFFFF', stroke: '#0E4D6B', strokeWidth: 2 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="forecastAch"
                      name="Quarterly Forecast"
                      stroke="#C81E24"
                      strokeWidth={2.5}
                      strokeDasharray="5 4"
                      connectNulls={true}
                      dot={{ r: 4, fill: '#FFFFFF', stroke: '#C81E24', strokeWidth: 2 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="py-10 px-4 text-center bg-slate-50 border border-dashed border-slate-200 rounded-md space-y-2">
                <p className="font-semibold text-slate-800">
                  No verified YTD 2026 actuals or historical points recorded yet for {kpi.code}
                </p>
                <p className="text-slate-500 max-w-lg mx-auto">
                  Enter verified YTD 2026 data and attach a reliable data source to plot historical 2026 performance and calculate Q1–Q4 2027 quarterly forecasts.
                </p>
                {canEdit && onUpdateKpi && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onUpdateKpi(kpi.code);
                    }}
                    className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Enter YTD 2026 &amp; Source Data
                  </button>
                )}
              </div>
            )}
          </section>

          {/* 2-Column Data Breakdown: Historical Points vs Quarterly Forecasts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Historical Data Points */}
            <section className="lg:col-span-5 border border-slate-200 rounded-md overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-4 h-4 text-[#0E4D6B]" />
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Historical Data Points (2026)
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  {details.historicalPoints.length} logged
                </span>
              </div>

              {details.historicalPoints.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-white border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="text-left font-semibold px-3 py-2">Period</th>
                        <th className="text-right font-semibold px-3 py-2">Actual</th>
                        <th className="text-right font-semibold px-3 py-2">Ach %</th>
                        <th className="text-left font-semibold px-3 py-2">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {details.historicalPoints.map((pt) => (
                        <tr key={pt.period} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                            {pt.period}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                            {pt.actualRaw}
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-700">
                            {pt.achievementPct !== null ? `${pt.achievementPct}%` : '—'}
                          </td>
                          <td className="px-3 py-2.5 text-slate-600 truncate max-w-[140px]" title={pt.sourceRef}>
                            {pt.sourceRef || kpi.dataSource}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-5 text-center text-slate-500 space-y-1">
                  <p className="font-medium text-slate-700">Awaiting Historical Entries</p>
                  <p>
                    Add Q1–Q4 2026 or YTD 2026 data points from verified tracking sheets.
                  </p>
                </div>
              )}
            </section>

            {/* Quarterly Forecasts */}
            <section className="lg:col-span-7 border border-slate-200 rounded-md overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Quarterly Forecasts (Q1–Q4 2027)
                </h3>
                <span className="font-mono text-[11px] text-slate-500">
                  Target SLA: {kpi.target}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-white border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="text-left font-semibold px-3 py-2">Quarter</th>
                      <th className="text-right font-semibold px-3 py-2">Projected</th>
                      <th className="text-right font-semibold px-3 py-2">Ach %</th>
                      <th className="text-left font-semibold px-3 py-2">Outlook</th>
                      <th className="text-left font-semibold px-3 py-2">Operational Driver</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {details.quarterlyForecasts.map((q) => (
                      <tr key={q.quarter} className="hover:bg-slate-50">
                        <td className="px-3 py-2.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {q.quarter}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-[#0E4D6B] whitespace-nowrap">
                          {q.projectedRaw}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {q.projectedAchievementPct !== null ? `${q.projectedAchievementPct}%` : '—'}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <span
                            className={`font-semibold ${
                              q.confidence === 'High'
                                ? 'text-[#15803D]'
                                : q.confidence === 'Medium'
                                ? 'text-[#B45309]'
                                : q.confidence === 'Needs Intervention'
                                ? 'text-[#B91C1C]'
                                : 'text-slate-500'
                            }`}
                          >
                            {q.confidence}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-slate-600 leading-snug">
                          {q.driverNote}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Verifiable Data Source & Governance Note */}
          <section className="border border-slate-200 rounded-md p-4 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                <FileCheck2 className="w-4 h-4 text-[#0E4D6B]" />
                <span>Verifiable Source Citation &amp; Note</span>
              </p>
              <p className="text-slate-700">
                System Tracker: <strong>{kpi.dataSource}</strong>
                {kpi.verifiedSourceRef ? ` · Verified Ref: ${kpi.verifiedSourceRef}` : ''}
                {kpi.lastVerifiedAt ? ` · Updated ${kpi.lastVerifiedAt.slice(0, 10)}` : ''}
              </p>
              {kpi.remark && <p className="text-slate-500">{kpi.remark}</p>}
            </div>
          </section>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {canEdit && onUpdateKpi && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onUpdateKpi(kpi.code);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md whitespace-nowrap cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                Update YTD 2026 &amp; Source
              </button>
            )}
            {canOpenFormula && onOpenFormula && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenFormula(kpi.code);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap cursor-pointer"
              >
                <span>Open Formula Engine</span>
                <ArrowUpRight className="w-3.5 h-3.5 text-[#0E4D6B]" />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
