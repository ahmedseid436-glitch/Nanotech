import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { KpiRecord } from '../../types/dashboard';
import { getStatusColorHex } from '../StatusText';

interface CorporateKpiChartProps {
  kpis: KpiRecord[];
  onSelectKpi?: (code: string) => void;
  height?: number;
}

export function CorporateKpiChart({
  kpis,
  onSelectKpi,
  height = 340,
}: CorporateKpiChartProps) {
  const corporateKpis = kpis
    .filter((k) => k.type === 'CORPORATE')
    .map((k) => ({
      code: k.code,
      name: k.name,
      achievement: k.achievementPct ?? 0,
      actualRaw: k.actualRaw,
      target: k.target,
      owner: k.owner,
      department: k.department,
      status: k.status,
      approval: k.approval,
    }));

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={corporateKpis}
          layout="vertical"
          margin={{ top: 8, right: 48, left: 4, bottom: 8 }}
          barCategoryGap="24%"
        >
          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
          <XAxis
            type="number"
            domain={[0, 105]}
            ticks={[0, 25, 50, 75, 100]}
            tickFormatter={(v) => `${v}%`}
            tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
            axisLine={{ stroke: '#CBD5E1' }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="code"
            width={40}
            tick={{ fontSize: 12, fontWeight: 600, fill: '#0F172A', fontFamily: 'IBM Plex Mono' }}
            axisLine={false}
            tickLine={false}
          />
          <ReferenceLine
            x={100}
            stroke="#0F172A"
            strokeDasharray="4 4"
            strokeWidth={1.25}
          />
          <Tooltip
            cursor={{ fill: '#F1F5F9' }}
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const d = payload[0].payload;
              return (
                <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 shadow-sm text-xs max-w-[260px]">
                  <p className="font-semibold text-slate-900 mb-1">
                    {d.code} · {d.name}
                  </p>
                  <div className="space-y-0.5 text-slate-600 font-mono tabular-nums">
                    <p>
                      Achievement: <strong className="text-slate-900">{d.achievement}%</strong> ({d.status})
                    </p>
                    <p>
                      Actual: <strong className="text-slate-900">{d.actualRaw}</strong> · Target: {d.target}
                    </p>
                    <p className="font-sans text-slate-500 pt-1">
                      Owner: {d.owner} · {d.approval}
                    </p>
                    <p className="font-sans text-[#0E4D6B] font-medium pt-0.5">
                      Click bar for Historical &amp; Forecast Breakdown
                    </p>
                  </div>
                </div>
              );
            }}
          />
          <Bar
            dataKey="achievement"
            radius={[0, 3, 3, 0]}
            onClick={(entry) => {
              const payload = (entry as { payload?: { code?: string } })?.payload;
              if (onSelectKpi && payload?.code) {
                onSelectKpi(String(payload.code));
              }
            }}
            className={onSelectKpi ? 'cursor-pointer' : ''}
          >
            {corporateKpis.map((entry) => (
              <Cell key={entry.code} fill={getStatusColorHex(entry.status)} />
            ))}
            <LabelList
              dataKey="achievement"
              position="right"
              formatter={(v: unknown) => (Number(v) === 0 ? '0% / Pending' : `${v}%`)}
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                fill: '#0F172A',
                fontFamily: 'IBM Plex Mono',
              }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
