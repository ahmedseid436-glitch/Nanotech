import { useState } from 'react';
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
import type { MonthlyTrajectoryPoint } from '../../types/dashboard';

interface TrajectoryChartProps {
  data: MonthlyTrajectoryPoint[];
  height?: number;
  compact?: boolean;
}

const SERIES_META = [
  { key: 'corporateMean', label: 'Corporate Mean', color: '#0F172A', dashed: true },
  { key: 'logistics', label: 'Logistics', color: '#0E4D6B', dashed: false },
  { key: 'procurement', label: 'Procurement', color: '#C81E24', dashed: false },
  { key: 'misIt', label: 'MIS / IT', color: '#2563EB', dashed: false },
  { key: 'regulatory', label: 'Regulatory', color: '#D97706', dashed: false },
] as const;

export function TrajectoryChart({
  data,
  height = 300,
  compact = false,
}: TrajectoryChartProps) {
  const [hiddenKeys, setHiddenKeys] = useState<Record<string, boolean>>({});

  if (data.length === 0) {
    return (
      <div
        className="w-full flex flex-col items-center justify-center text-center bg-slate-50/70 border border-dashed border-slate-200 rounded-md px-6"
        style={{ height }}
      >
        <p className="text-xs font-semibold text-slate-800">
          No Verified Historical Trajectory Data Yet
        </p>
        <p className="text-xs text-slate-500 mt-1 max-w-md">
          Enter verified YTD 2026 and Q1–Q4 2026 KPI achievements with data source references to plot corporate and departmental trajectory curves.
        </p>
      </div>
    );
  }

  const latest = data[data.length - 1];

  const toggleSeries = (key: string) => {
    setHiddenKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 mb-3">
        {SERIES_META.map((s) => {
          const isHidden = Boolean(hiddenKeys[s.key]);
          const val = latest ? latest[s.key] : 0;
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
                className="w-3 h-0.5 inline-block"
                style={{
                  backgroundColor: s.color,
                  borderBottom: s.dashed ? `2px dashed ${s.color}` : undefined,
                }}
                aria-hidden="true"
              />
              <span className="font-medium text-slate-700">{s.label}</span>
              {!compact && (
                <span className="font-mono tabular-nums text-slate-500">({val.toFixed(1)}%)</span>
              )}
            </button>
          );
        })}
      </div>

      <div className="w-full" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 28, left: 4, bottom: 4 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
            <XAxis
              dataKey="month"
              padding={{ left: 10, right: 12 }}
              tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
              axisLine={{ stroke: '#CBD5E1' }}
              tickLine={false}
            />
            <YAxis
              domain={[60, 105]}
              ticks={[60, 70, 80, 90, 100]}
              tickFormatter={(v) => `${v}%`}
              width={44}
              tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
              axisLine={false}
              tickLine={false}
            />
            <ReferenceLine
              y={100}
              stroke="#0F172A"
              strokeDasharray="4 4"
              strokeWidth={1}
              label={{
                value: '100% Target',
                position: 'insideTopRight',
                fill: '#475569',
                fontSize: 10,
                fontFamily: 'IBM Plex Mono',
              }}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                return (
                  <div className="bg-white border border-slate-200 rounded-md px-3 py-2.5 shadow-sm text-xs">
                    <p className="font-semibold text-slate-900 mb-1.5 font-mono">{label}</p>
                    <div className="space-y-1 font-mono tabular-nums">
                      {payload.map((entry) => (
                        <div key={String(entry.dataKey)} className="flex items-center justify-between gap-4">
                          <span style={{ color: entry.color }} className="font-sans font-medium">
                            {entry.name}
                          </span>
                          <span className="font-semibold text-slate-900">
                            {Number(entry.value).toFixed(1)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }}
            />
            {SERIES_META.map(
              (s) =>
                !hiddenKeys[s.key] && (
                  <Line
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={s.label}
                    stroke={s.color}
                    strokeWidth={s.key === 'corporateMean' ? 2.5 : 2}
                    strokeDasharray={s.dashed ? '5 4' : undefined}
                    dot={{ r: 3.5, fill: '#FFFFFF', stroke: s.color, strokeWidth: 2 }}
                    activeDot={{ r: 5 }}
                  />
                )
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
