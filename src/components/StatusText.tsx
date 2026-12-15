import { useEffect, useRef, useState } from 'react';
import type { KpiStatus } from '../types/dashboard';

export function getStatusColorHex(status: KpiStatus | string): string {
  switch (status) {
    case 'On Track':
    case 'Low Risk':
    case 'LOW RISK':
    case 'Healthy':
    case 'Verified & Approved':
      return '#16A34A';
    case 'Watch':
    case 'WATCH':
    case 'Overstock':
      return '#D97706';
    case 'At Risk':
    case 'High Risk':
    case 'HIGH RISK':
    case 'Stockout':
    case 'Critical':
    case 'Action Required':
      return '#DC2626';
    default:
      return '#64748B';
  }
}

export function getStatusTextClass(status: KpiStatus | string): string {
  switch (status) {
    case 'On Track':
    case 'Low Risk':
    case 'LOW RISK':
    case 'Healthy':
    case 'Verified & Approved':
      return 'text-[#15803D]';
    case 'Watch':
    case 'WATCH':
    case 'Overstock':
      return 'text-[#B45309]';
    case 'At Risk':
    case 'High Risk':
    case 'HIGH RISK':
    case 'Stockout':
    case 'Critical':
    case 'Action Required':
      return 'text-[#B91C1C]';
    default:
      return 'text-slate-600';
  }
}

interface StatusTextProps {
  status: string;
  className?: string;
}

/**
 * Unboxed semantic status label with explicit text and crisp tabular typography (zero pills).
 */
export function StatusText({ status, className = '' }: StatusTextProps) {
  const prevStatusRef = useRef(status);
  const [settling, setSettling] = useState(false);

  useEffect(() => {
    if (prevStatusRef.current === status) return;
    prevStatusRef.current = status;
    setSettling(true);
    const timer = window.setTimeout(() => setSettling(false), 360);
    return () => window.clearTimeout(timer);
  }, [status]);

  return (
    <span
      className={`inline-block font-semibold text-xs whitespace-nowrap transition-colors duration-200 ${getStatusTextClass(status)} ${
        settling ? 'animate-kpi-settle' : ''
      } ${className}`}
    >
      {status}
    </span>
  );
}
