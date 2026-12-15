import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { StockSku } from '../../types/dashboard';
import { CRITICAL_MOS_THRESHOLD, POLICY_MAX_MOS, POLICY_MIN_MOS } from '../../utils/analytics';

interface StockMosChartProps {
  skus: StockSku[];
  onSelectSku: (skuId: string) => void;
  height?: number;
}

export function StockMosChart({ skus, onSelectSku, height = 340 }: StockMosChartProps) {
  if (skus.length === 0) {
    return (
      <div
        className="w-full flex flex-col items-center justify-center text-center bg-slate-50/70 border border-dashed border-slate-200 rounded-md px-6"
        style={{ height: Math.min(height, 260) }}
      >
        <p className="text-xs font-semibold text-slate-800">
          No Real Stock SKUs Entered Yet
        </p>
        <p className="text-xs text-slate-500 mt-1 max-w-md">
          Import your weekly stock status CSV or add stock items manually across all 9 hubs (including Dessie) to visualize MOS coverage against the 5–12 month policy band.
        </p>
      </div>
    );
  }

  // Ordered to match SMT Fig. P1 with clear pipeline lift comparison
  const chartData = [...skus]
    .sort((a, b) => a.nationalMos - b.nationalMos)
    .map((sku) => ({
      id: sku.id,
      name: sku.name,
      shortName: sku.shortName,
      nationalMos: sku.nationalMos,
      pipelineMos: sku.pipelineMos,
      totalMos: sku.totalMos,
      riskLevel: sku.riskLevel,
      unitLabel: sku.unitLabel,
      nationalSohUnits: sku.nationalSohUnits,
      pipelineUnits: sku.pipelineUnits,
    }));

  return (
    <div className="w-full">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3 text-xs text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-[#0E4D6B] inline-block" aria-hidden="true" />
            <span>National MOS (SOH)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-[#DC2626] inline-block" aria-hidden="true" />
            <span>High Risk (&lt;2m)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-[#D97706] inline-block" aria-hidden="true" />
            <span>Overstock (&gt;12m)</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-xs bg-[#60A5FA] inline-block" aria-hidden="true" />
            <span>Incoming Pipeline (+MOS)</span>
          </span>
        </div>
        <span className="font-mono text-[11px] text-slate-500">
          Shaded Band: 5–12 mo Policy Min–Max · Click any bar for 360°
        </span>
      </div>

      <div className="w-full" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={chartData}
            layout="vertical"
            margin={{ top: 24, right: 32, left: 10, bottom: 8 }}
            barCategoryGap="24%"
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
            <ReferenceArea x1={POLICY_MIN_MOS} x2={POLICY_MAX_MOS} fill="#F1F5F9" fillOpacity={0.85} />
            <ReferenceLine
              x={CRITICAL_MOS_THRESHOLD}
              stroke="#DC2626"
              strokeDasharray="3 3"
              strokeWidth={1.25}
              label={{
                value: '2m Risk',
                position: 'top',
                offset: 8,
                fill: '#DC2626',
                fontSize: 10,
                fontFamily: 'IBM Plex Mono',
              }}
            />
            <ReferenceLine
              x={POLICY_MIN_MOS}
              stroke="#0E4D6B"
              strokeDasharray="3 3"
              strokeWidth={1}
              label={{
                value: '5m Min',
                position: 'top',
                offset: 8,
                fill: '#0E4D6B',
                fontSize: 10,
                fontFamily: 'IBM Plex Mono',
              }}
            />
            <ReferenceLine
              x={POLICY_MAX_MOS}
              stroke="#0E4D6B"
              strokeDasharray="3 3"
              strokeWidth={1}
              label={{
                value: '12m Max',
                position: 'top',
                offset: 8,
                fill: '#0E4D6B',
                fontSize: 10,
                fontFamily: 'IBM Plex Mono',
              }}
            />
            <XAxis
              type="number"
              domain={[0, 14]}
              ticks={[0, 2, 4, 6, 8, 10, 12, 14]}
              tickFormatter={(v) => `${v}m`}
              tick={{ fontSize: 11, fill: '#475569', fontFamily: 'IBM Plex Mono' }}
              axisLine={{ stroke: '#CBD5E1' }}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="shortName"
              width={118}
              tick={{ fontSize: 11, fontWeight: 600, fill: '#0F172A' }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              cursor={{ fill: '#E2E8F0', fillOpacity: 0.35 }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const d = payload[0].payload;
                return (
                  <div className="bg-white border border-slate-200 rounded-md px-3.5 py-2.5 shadow-sm text-xs max-w-[270px]">
                    <p className="font-semibold text-slate-900 mb-1">{d.name}</p>
                    <div className="space-y-0.5 font-mono tabular-nums text-slate-600">
                      <p>
                        National SOH: <strong className="text-slate-900">{d.nationalMos.toFixed(2)} mo</strong> (
                        {d.nationalSohUnits.toLocaleString()} {d.unitLabel})
                      </p>
                      <p>
                        Incoming Pipeline:{' '}
                        <strong className="text-[#0E4D6B]">+{d.pipelineMos.toFixed(2)} mo</strong> (
                        {d.pipelineUnits.toLocaleString()} {d.unitLabel})
                      </p>
                      <p>
                        Post-Pipeline Total:{' '}
                        <strong className="text-slate-900">{d.totalMos.toFixed(2)} mo</strong>
                      </p>
                      <p className="font-sans text-[#C81E24] pt-1 font-medium">
                        Click bar to open 9-Hub Port &amp; Refill 360°
                      </p>
                    </div>
                  </div>
                );
              }}
            />
            <Bar
              dataKey="nationalMos"
              stackId="mos"
              radius={[0, 0, 0, 0]}
              onClick={(entry) => {
                const payload = (entry as { payload?: { id?: string } })?.payload;
                if (payload?.id) onSelectSku(String(payload.id));
              }}
              className="cursor-pointer"
            >
              {chartData.map((entry) => (
                <Cell
                  key={entry.id}
                  fill={
                    entry.nationalMos < CRITICAL_MOS_THRESHOLD
                      ? '#DC2626'
                      : entry.nationalMos > POLICY_MAX_MOS
                      ? '#D97706'
                      : '#0E4D6B'
                  }
                />
              ))}
            </Bar>
            <Bar
              dataKey="pipelineMos"
              stackId="mos"
              fill="#60A5FA"
              radius={[0, 3, 3, 0]}
              onClick={(entry) => {
                const payload = (entry as { payload?: { id?: string } })?.payload;
                if (payload?.id) onSelectSku(String(payload.id));
              }}
              className="cursor-pointer"
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
