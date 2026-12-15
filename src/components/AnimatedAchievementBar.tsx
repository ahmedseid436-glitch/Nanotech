import { useEffect, useRef, useState } from 'react';
import { getStatusColorHex } from './StatusText';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

interface AnimatedMetricValueProps {
  value: number | null;
  suffix?: string;
  decimals?: number;
  fallback?: string;
  className?: string;
}

/**
 * Smoothly interpolates numeric KPI metrics & achievement percentages using requestAnimationFrame
 * while preserving tabular numerals so layout geometry never shifts.
 */
export function AnimatedMetricValue({
  value,
  suffix = '',
  decimals = 0,
  fallback = 'Pending',
  className = '',
}: AnimatedMetricValueProps) {
  const [displayValue, setDisplayValue] = useState<number | null>(value);
  const [isSettling, setIsSettling] = useState(false);
  const prevValueRef = useRef<number | null>(value);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const prev = prevValueRef.current;
    prevValueRef.current = value;

    if (value === null) {
      setDisplayValue(null);
      setIsSettling(false);
      return;
    }

    if (prefersReducedMotion()) {
      setDisplayValue(value);
      return;
    }

    const startVal = prev === null ? 0 : prev;
    if (startVal === value && displayValue === value) {
      return;
    }

    setIsSettling(true);
    const duration = 420;
    const startTime = performance.now();

    const step = (now: number) => {
      const elapsed = now - startTime;
      const t = Math.min(1, elapsed / duration);
      // Smooth cubic-out curve matching cubic-bezier(0.16, 1, 0.3, 1) feel
      const eased = 1 - Math.pow(1 - t, 3);
      const next = startVal + (value - startVal) * eased;
      setDisplayValue(next);
      if (t < 1) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        setDisplayValue(value);
        setIsSettling(false);
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    };
  }, [value]);

  if (displayValue === null) {
    return <span className={className}>{fallback}</span>;
  }

  const formatted =
    decimals > 0 ? displayValue.toFixed(decimals) : Math.round(displayValue).toString();

  return (
    <span
      className={`tabular-nums ${isSettling ? 'animate-kpi-settle' : ''} ${className}`}
    >
      {formatted}
      {suffix}
    </span>
  );
}

interface AnimatedAchievementBarProps {
  /** Achievement percentage 0..100+ (null when pending/awaiting YTD) */
  percentage: number | null;
  /** Semantic status used to resolve bar color unless colorHex is supplied */
  status?: string;
  /** Optional explicit hex color override */
  colorHex?: string;
  /** Track height preset */
  heightClass?: string;
  /** Optional identifier or raw value key so any data update triggers smooth shimmer feedback */
  updateKey?: string | number | null;
  /** Shows a continuous subtle loading sweep while external data is loading */
  isLoading?: boolean;
  /** Optional accessibility label */
  ariaLabel?: string;
  className?: string;
}

/**
 * GPU-composited KPI progress bar using transform: scaleX(...) with smooth entry,
 * live update shimmer sweep, and clean pending/loading states.
 */
export function AnimatedAchievementBar({
  percentage,
  status = 'Pending',
  colorHex,
  heightClass = 'h-1.5',
  updateKey,
  isLoading = false,
  ariaLabel,
  className = '',
}: AnimatedAchievementBarProps) {
  const targetRatio =
    percentage === null ? 0 : Math.max(0, Math.min(1, percentage / 100));
  const [renderedRatio, setRenderedRatio] = useState<number>(() =>
    prefersReducedMotion() ? targetRatio : 0
  );
  const [showUpdateSweep, setShowUpdateSweep] = useState(false);
  const firstRenderRef = useRef(true);
  const prevSnapshotRef = useRef<string>(`${percentage ?? 'null'}::${updateKey ?? ''}`);

  // Animate bar fill from 0 on first mount and smoothly transition on updates
  useEffect(() => {
    if (prefersReducedMotion()) {
      setRenderedRatio(targetRatio);
      return;
    }

    const frame = window.requestAnimationFrame(() => {
      setRenderedRatio(targetRatio);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [targetRatio]);

  // Trigger a crisp 750ms shimmer sweep across the bar when data updates after initial mount
  useEffect(() => {
    const snapshot = `${percentage ?? 'null'}::${updateKey ?? ''}`;
    if (firstRenderRef.current) {
      firstRenderRef.current = false;
      prevSnapshotRef.current = snapshot;
      return;
    }
    if (prevSnapshotRef.current === snapshot) return;
    prevSnapshotRef.current = snapshot;

    if (prefersReducedMotion()) return;
    setShowUpdateSweep(true);
    const timer = window.setTimeout(() => setShowUpdateSweep(false), 780);
    return () => window.clearTimeout(timer);
  }, [percentage, updateKey]);

  const fillHex = colorHex ?? getStatusColorHex(status);
  const clampedPct = percentage === null ? 0 : Math.max(0, Math.min(100, Math.round(percentage)));

  return (
    <div
      role="progressbar"
      aria-label={ariaLabel ?? 'KPI achievement progress'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percentage !== null ? clampedPct : undefined}
      className={`relative w-full ${heightClass} bg-slate-100 rounded-xs overflow-hidden ${className}`}
    >
      {/* Compositor-scaled progress fill */}
      <div
        className="absolute inset-y-0 left-0 w-full origin-left rounded-xs transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
        style={{
          transform: `scaleX(${renderedRatio})`,
          backgroundColor: percentage !== null ? fillHex : 'transparent',
        }}
      />

      {/* Subtle loading shimmer while awaiting external fetch or right after live update */}
      {isLoading && (
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-slate-300/60 to-transparent animate-kpi-shimmer-loop pointer-events-none"
        />
      )}

      {!isLoading && showUpdateSweep && (
        <div
          aria-hidden="true"
          className="absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent animate-kpi-shimmer pointer-events-none"
        />
      )}
    </div>
  );
}
