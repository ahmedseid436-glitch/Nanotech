import type { KpiStatus } from '../types/dashboard';
import { getStatusColorHex } from './StatusText';

interface KpiSparklineProps {
  series: number[];
  status: KpiStatus;
  deltaPct?: number;
  compact?: boolean;
  monthLabels?: string[];
}

const DEFAULT_MONTHS = ['Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov'];

export function KpiSparkline({
  series,
  status,
  deltaPct,
  compact = false,
  monthLabels = DEFAULT_MONTHS,
}: KpiSparklineProps) {
  const hasRealValues = series.length >= 2 && series.some((v) => v > 0);
  if (!hasRealValues || status === 'Pending') {
    return (
      <div className="inline-flex items-center gap-1.5 text-[10px] font-mono text-slate-400">
        <svg
          width={compact ? 54 : 68}
          height={compact ? 18 : 22}
          viewBox={`0 0 ${compact ? 54 : 68} ${compact ? 18 : 22}`}
          aria-hidden="true"
        >
          <line
            x1="2"
            y1={compact ? 9 : 11}
            x2={compact ? 52 : 66}
            y2={compact ? 9 : 11}
            stroke="#CBD5E1"
            strokeWidth="1.25"
            strokeDasharray="3 3"
          />
        </svg>
        <span>—</span>
      </div>
    );
  }

  const width = compact ? 54 : 68;
  const height = compact ? 18 : 22;
  const padX = 3;
  const padY = 3;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const max = Math.max(100, ...series);
  const min = Math.min(...series, Math.max(0, Math.min(...series) - 8));
  const range = Math.max(4, max - min);

  const coords = series.map((val, idx) => {
    const x = padX + (idx / Math.max(1, series.length - 1)) * innerW;
    const y = padY + innerH - ((val - min) / range) * innerH;
    return { x, y, val };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const areaPoints = `${coords[0].x.toFixed(1)},${height - 1} ${polylinePoints} ${coords[coords.length - 1].x.toFixed(1)},${height - 1}`;
  const color = getStatusColorHex(status);
  const last = coords[coords.length - 1];

  const tooltip = series
    .map((v, idx) => `${monthLabels[idx] ?? `M${idx + 1}`}: ${v}%`)
    .join(' · ');

  return (
    <div
      className="inline-flex items-center gap-1.5"
      title={`6-Month Trajectory (${tooltip})`}
    >
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        className="overflow-visible shrink-0"
        role="img"
        aria-label={`6-month trend: ${tooltip}`}
      >
        <polygon points={areaPoints} fill={color} fillOpacity={0.1} />
        <polyline
          fill="none"
          stroke={color}
          strokeWidth={compact ? 1.6 : 1.85}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polylinePoints}
        />
        {coords.map((pt, idx) => (
          <circle
            key={`${pt.x}-${idx}`}
            cx={pt.x}
            cy={pt.y}
            r={idx === coords.length - 1 ? 2.4 : 1.2}
            fill={idx === coords.length - 1 ? color : '#FFFFFF'}
            stroke={color}
            strokeWidth={idx === coords.length - 1 ? 0 : 1}
          />
        ))}
        <title>{tooltip}</title>
      </svg>
      {typeof deltaPct === 'number' && deltaPct !== 0 && (
        <span
          className={`font-mono tabular-nums font-medium ${
            compact ? 'text-[10px]' : 'text-[11px]'
          } ${deltaPct > 0 ? 'text-slate-600' : 'text-[#B91C1C]'}`}
        >
          {deltaPct > 0 ? `+${deltaPct}%` : `${deltaPct}%`}
        </span>
      )}
      {last && typeof deltaPct === 'number' && deltaPct === 0 && (
        <span className="font-mono tabular-nums text-[10px] text-slate-400">0%</span>
      )}
    </div>
  );
}
