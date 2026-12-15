import { useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { DemandMonthPoint, PipelineMilestone } from '../../types/dashboard';

interface DemandCalendarChartProps {
  demandSeries: DemandMonthPoint[];
  milestones: PipelineMilestone[];
  height?: number;
}

export function DemandCalendarChart({
  demandSeries,
  milestones,
  height = 220,
}: DemandCalendarChartProps) {
  const defaultSelected =
    milestones.find((m) => m.id === 'm4')?.id ?? milestones[0]?.id ?? '';
  const [selectedId, setSelectedId] = useState<string>(defaultSelected);

  const selected = milestones.find((m) => m.id === selectedId) ?? milestones[0];
  const peakPoint =
    demandSeries.length > 0
      ? demandSeries.reduce((best, cur) =>
          cur.unitsMillion > best.unitsMillion ? cur : best
        )
      : null;

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-baseline justify-between gap-4 mb-2">
          <p className="text-xs text-slate-600">
            National Monthly Unit Demand Trajectory
          </p>
          <p className="font-mono tabular-nums text-sm font-semibold text-slate-900">
            {peakPoint
              ? `Peak: ${peakPoint.unitsMillion.toFixed(2)}M units (${peakPoint.month})`
              : 'Awaiting Monthly Demand Feed'}
          </p>
        </div>
        {demandSeries.length === 0 ? (
          <div
            className="w-full flex flex-col items-center justify-center text-center bg-slate-50/70 border border-dashed border-slate-200 rounded-md px-6"
            style={{ height: Math.min(height, 190) }}
          >
            <p className="text-xs font-semibold text-slate-800">
              No Monthly Demand History Loaded
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md">
              Import verified weekly stock &amp; AMC sheets across the 9 hubs to generate real monthly national demand trends.
            </p>
          </div>
        ) : (
          <div className="w-full" style={{ height }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={demandSeries} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                <defs>
                  <linearGradient id="dktDemandFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#0E4D6B" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#0E4D6B" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="month"
                  tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 5]}
                  ticks={[0, 1.5, 3, 4.5]}
                  tickFormatter={(v) => `${v}M`}
                  width={42}
                  tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    const val = Number(payload[0].value);
                    return (
                      <div className="bg-white border border-slate-200 rounded-md px-3 py-2 shadow-sm text-xs">
                        <p className="font-semibold text-slate-900 font-mono">{label}</p>
                        <p className="text-slate-700 font-mono tabular-nums">
                          National Demand: <strong>{val.toFixed(2)}M units</strong>
                        </p>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="unitsMillion"
                  stroke="#0E4D6B"
                  strokeWidth={2.5}
                  fill="url(#dktDemandFill)"
                  dot={{ r: 4, fill: '#FFFFFF', stroke: '#0E4D6B', strokeWidth: 2 }}
                  activeDot={{ r: 6, fill: '#C81E24', stroke: '#FFFFFF' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Interactive Consignment & Milestone Arrival Calendar */}
      <div className="border-t border-slate-200 pt-4">
        <p className="text-xs font-semibold text-slate-700 mb-3">
          Pipeline Arrival &amp; Operations Calendar (Live milestones from active shipments)
        </p>
        {milestones.length === 0 ? (
          <div className="py-6 px-4 text-center bg-slate-50/70 border border-dashed border-slate-200 rounded-md text-xs text-slate-500">
            Add or import procurement consignments above to populate arrival milestones and EDD timelines.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {milestones.map((m) => {
                const isSelected = m.id === selected?.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedId(m.id)}
                    className={`text-left p-2.5 rounded-md border transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#0E4D6B] border-[#0E4D6B] text-white'
                        : 'bg-slate-50 border-slate-200 text-slate-800 hover:border-slate-300 hover:bg-white'
                    }`}
                  >
                    <p
                      className={`font-mono text-[11px] font-medium truncate ${
                        isSelected
                          ? 'text-sky-100'
                          : m.severity === 'critical'
                          ? 'text-[#C81E24]'
                          : 'text-slate-500'
                      }`}
                    >
                      {m.dateLabel}
                    </p>
                    <p className="text-xs font-semibold mt-1 leading-snug line-clamp-2">{m.title}</p>
                  </button>
                );
              })}
            </div>

            {selected && (
              <div className="mt-4 pt-4 border-t border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-4 text-sm">
                <div className="md:col-span-7">
                  <p className="text-xs font-mono text-[#C81E24] font-semibold">
                    {selected.dateLabel} · {selected.category}
                  </p>
                  <h4 className="font-display font-semibold text-slate-900 mt-0.5">{selected.title}</h4>
                  <p className="text-slate-600 text-xs mt-1 leading-relaxed">{selected.summary}</p>
                </div>
                <div className="md:col-span-5 bg-slate-50 border border-slate-200 rounded-md p-3">
                  <p className="text-xs font-semibold text-slate-900 mb-1">Action &amp; Executive Impact</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{selected.actionImpact}</p>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
