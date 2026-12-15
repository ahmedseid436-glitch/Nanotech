import { useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus } from 'lucide-react';
import type { MonthlySpendPoint, ProcurementOrder } from '../../types/dashboard';
import { summarizeMonthlySpend } from '../../utils/analytics';

interface MonthlySpendTrendsChartProps {
  data: MonthlySpendPoint[];
  orders: ProcurementOrder[];
  height?: number;
  readOnly?: boolean;
  onManageSpend?: () => void;
}

const SPEND_SERIES_META = [
  { key: 'procurementSpendUsd', label: 'Procurement Spend', color: '#0E4D6B' },
  { key: 'operationalSpendUsd', label: 'Operational Spend', color: '#C81E24' },
  { key: 'totalSpendUsd', label: 'Total Spend', color: '#0F172A' },
  { key: 'budgetCapUsd', label: 'Budget Cap', color: '#64748B' },
] as const;

function formatUsdCompact(value: number): string {
  if (Math.abs(value) >= 1_000_000) {
    return `$${(value / 1_000_000).toFixed(2)}M`;
  }
  if (Math.abs(value) >= 1_000) {
    return `$${Math.round(value / 1_000).toLocaleString()}k`;
  }
  return `$${Math.round(value).toLocaleString()}`;
}

export function MonthlySpendTrendsChart({
  data,
  orders,
  height = 300,
  readOnly = false,
  onManageSpend,
}: MonthlySpendTrendsChartProps) {
  const [chartMode, setChartMode] = useState<'bars' | 'trend'>('bars');
  const [hiddenKeys, setHiddenKeys] = useState<Record<string, boolean>>({});

  const summary = summarizeMonthlySpend(data, orders);

  const toggleSeries = (key: string) => {
    setHiddenKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  if (summary.rows.length === 0) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-3 border-b border-slate-100 text-xs">
          <div>
            <p className="text-slate-500">YTD Procurement Spend</p>
            <p className="font-mono tabular-nums text-lg font-bold text-slate-400 mt-0.5">Pending</p>
          </div>
          <div>
            <p className="text-slate-500">YTD Operational Spend</p>
            <p className="font-mono tabular-nums text-lg font-bold text-slate-400 mt-0.5">Pending</p>
          </div>
          <div>
            <p className="text-slate-500">Budget Utilization</p>
            <p className="font-mono tabular-nums text-lg font-bold text-slate-400 mt-0.5">Awaiting Data</p>
          </div>
          <div>
            <p className="text-slate-500">Active Pipeline Committed</p>
            <p className="font-mono tabular-nums text-lg font-bold text-[#0E4D6B] mt-0.5">
              {summary.activePipelineCommittedUsd > 0
                ? formatUsdCompact(summary.activePipelineCommittedUsd)
                : '$0'}
            </p>
          </div>
        </div>

        <div
          className="w-full flex flex-col items-center justify-center text-center bg-slate-50/70 border border-dashed border-slate-200 rounded-md px-6"
          style={{ height: Math.max(220, height - 40) }}
        >
          <p className="text-xs font-semibold text-slate-800">
            No Monthly Procurement &amp; Operational Spend Logged Yet
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md">
            Record verified monthly procurement disbursements, warehouse &amp; fleet operational costs, and budget caps from SAP B1 / Finance ledgers to plot spend trends.
          </p>
          {!readOnly && onManageSpend && (
            <button
              type="button"
              onClick={onManageSpend}
              className="mt-3.5 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0B3C53] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Log Monthly Spend
            </button>
          )}
        </div>
      </div>
    );
  }

  const budgetStatusLabel =
    summary.totalBudgetCapUsd <= 0
      ? 'No Cap Set'
      : summary.budgetUtilizationPct > 100
      ? 'Over Budget'
      : summary.budgetUtilizationPct >= 90
      ? 'Watch'
      : 'Within Cap';

  const budgetStatusColor =
    summary.budgetUtilizationPct > 100
      ? 'text-[#B91C1C]'
      : summary.budgetUtilizationPct >= 90
      ? 'text-[#B45309]'
      : 'text-[#15803D]';

  return (
    <div className="space-y-4">
      {/* Top Tabular Spend Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-3 border-b border-slate-100 text-xs">
        <div>
          <p className="text-slate-500">YTD Procurement Spend</p>
          <p className="font-mono tabular-nums text-lg font-bold text-[#0E4D6B] mt-0.5">
            {formatUsdCompact(summary.totalProcurementUsd)}
          </p>
        </div>
        <div>
          <p className="text-slate-500">YTD Operational Spend</p>
          <p className="font-mono tabular-nums text-lg font-bold text-[#C81E24] mt-0.5">
            {formatUsdCompact(summary.totalOperationalUsd)}
          </p>
        </div>
        <div>
          <p className="text-slate-500">Total vs. Budget Cap</p>
          <p className={`font-mono tabular-nums text-lg font-bold mt-0.5 ${budgetStatusColor}`}>
            {formatUsdCompact(summary.totalCombinedUsd)}{' '}
            <span className="text-xs font-semibold">
              ({summary.budgetUtilizationPct.toFixed(1)}% · {budgetStatusLabel})
            </span>
          </p>
        </div>
        <div>
          <p className="text-slate-500">Active Pipeline Committed</p>
          <p className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
            {formatUsdCompact(summary.activePipelineCommittedUsd)}
          </p>
        </div>
      </div>

      {/* Controls Row: Series Filter Toggles + Chart Mode Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
          {SPEND_SERIES_META.map((s) => {
            const isHidden = Boolean(hiddenKeys[s.key]);
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => toggleSeries(s.key)}
                aria-pressed={!isHidden}
                className={`inline-flex items-center gap-1.5 text-xs transition-opacity whitespace-nowrap shrink-0 cursor-pointer ${
                  isHidden ? 'opacity-35 line-through' : 'opacity-100 hover:opacity-80'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-xs inline-block"
                  style={{ backgroundColor: s.color }}
                  aria-hidden="true"
                />
                <span className="font-medium text-slate-700">{s.label}</span>
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Spend chart display mode"
          className="inline-flex items-center p-0.5 bg-slate-100 rounded-md shrink-0"
        >
          <button
            type="button"
            onClick={() => setChartMode('bars')}
            className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              chartMode === 'bars'
                ? 'bg-white text-slate-900 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Monthly Split
          </button>
          <button
            type="button"
            onClick={() => setChartMode('trend')}
            className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              chartMode === 'trend'
                ? 'bg-white text-slate-900 font-semibold shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Trend Lines
          </button>
        </div>
      </div>

      {/* Recharts Visualization */}
      <div className="w-full" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={summary.rows}
            margin={{ top: 10, right: 20, left: 4, bottom: 4 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="month"
              tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
              axisLine={{ stroke: '#CBD5E1' }}
              tickLine={false}
            />
            <YAxis
              tickFormatter={(v) => formatUsdCompact(Number(v))}
              width={56}
              tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: '#F1F5F9', opacity: 0.6 }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0]?.payload as (typeof summary.rows)[number] | undefined;
                if (!row) return null;
                return (
                  <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 shadow-sm text-xs min-w-[220px]">
                    <p className="font-semibold text-slate-900 font-mono mb-1.5">{label}</p>
                    <div className="space-y-1 font-mono tabular-nums">
                      <div className="flex items-center justify-between gap-4">
                        <span className="font-sans text-[#0E4D6B] font-medium">Procurement</span>
                        <span className="font-semibold text-slate-900">
                          ${row.procurementSpendUsd.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="font-sans text-[#C81E24] font-medium">Operational</span>
                        <span className="font-semibold text-slate-900">
                          ${row.operationalSpendUsd.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100">
                        <span className="font-sans text-slate-700 font-semibold">Total Spend</span>
                        <span className="font-bold text-slate-900">
                          ${row.totalSpendUsd.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="font-sans text-slate-500">Budget Cap</span>
                        <span className="text-slate-700">${row.budgetCapUsd.toLocaleString()}</span>
                      </div>
                      <div className="flex items-center justify-between gap-4">
                        <span className="font-sans text-slate-500">Variance</span>
                        <span
                          className={`font-semibold ${
                            row.varianceUsd >= 0 ? 'text-[#15803D]' : 'text-[#B91C1C]'
                          }`}
                        >
                          {row.varianceUsd >= 0 ? '+' : '-'}$
                          {Math.abs(row.varianceUsd).toLocaleString()}
                        </span>
                      </div>
                    </div>
                    {row.sourceRef && (
                      <p className="text-[11px] text-slate-500 mt-1.5 pt-1 border-t border-slate-100 truncate">
                        Source: {row.sourceRef}
                      </p>
                    )}
                  </div>
                );
              }}
            />

            {chartMode === 'bars' ? (
              <>
                {!hiddenKeys.procurementSpendUsd && (
                  <Bar
                    dataKey="procurementSpendUsd"
                    name="Procurement Spend"
                    stackId="spend"
                    fill="#0E4D6B"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={42}
                  />
                )}
                {!hiddenKeys.operationalSpendUsd && (
                  <Bar
                    dataKey="operationalSpendUsd"
                    name="Operational Spend"
                    stackId="spend"
                    fill="#C81E24"
                    radius={[3, 3, 0, 0]}
                    maxBarSize={42}
                  />
                )}
              </>
            ) : (
              <>
                {!hiddenKeys.procurementSpendUsd && (
                  <Line
                    type="monotone"
                    dataKey="procurementSpendUsd"
                    name="Procurement Spend"
                    stroke="#0E4D6B"
                    strokeWidth={2.25}
                    dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#0E4D6B', strokeWidth: 2 }}
                    activeDot={{ r: 5 }}
                  />
                )}
                {!hiddenKeys.operationalSpendUsd && (
                  <Line
                    type="monotone"
                    dataKey="operationalSpendUsd"
                    name="Operational Spend"
                    stroke="#C81E24"
                    strokeWidth={2.25}
                    dot={{ r: 3.5, fill: '#FFFFFF', stroke: '#C81E24', strokeWidth: 2 }}
                    activeDot={{ r: 5 }}
                  />
                )}
              </>
            )}

            {!hiddenKeys.totalSpendUsd && (
              <Line
                type="monotone"
                dataKey="totalSpendUsd"
                name="Total Spend"
                stroke="#0F172A"
                strokeWidth={2}
                dot={{ r: 3, fill: '#0F172A' }}
                activeDot={{ r: 5 }}
              />
            )}
            {!hiddenKeys.budgetCapUsd && (
              <Line
                type="monotone"
                dataKey="budgetCapUsd"
                name="Budget Cap"
                stroke="#64748B"
                strokeWidth={1.75}
                strokeDasharray="5 4"
                dot={false}
              />
            )}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
