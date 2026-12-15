import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/dashboard';
import type { ThresholdAlertConfig, ThresholdAlertItem } from '../utils/alerts';
import { StatusText } from './StatusText';

interface AlertNotificationPanelProps {
  open: boolean;
  alerts: ThresholdAlertItem[];
  dismissedIds: string[];
  config: ThresholdAlertConfig;
  onClose: () => void;
  onOpenConfig: () => void;
  onInspectAlert: (alert: ThresholdAlertItem) => void;
  onDismissAlert: (id: string) => void;
  onRestoreDismissed: () => void;
  canConfigure?: boolean;
  allowedSections?: NavSection[];
}

type PanelFilter = 'all' | 'critical' | 'kpi' | 'inventory';

export function AlertNotificationPanel({
  open,
  alerts,
  dismissedIds,
  config,
  onClose,
  onOpenConfig,
  onInspectAlert,
  onDismissAlert,
  onRestoreDismissed,
  canConfigure = true,
  allowedSections = ['overview', 'inventory', 'kpis', 'calculator', 'smt'],
}: AlertNotificationPanelProps) {
  const [filter, setFilter] = useState<PanelFilter>('all');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const activeAlerts = useMemo(
    () => alerts.filter((a) => !dismissedIds.includes(a.id)),
    [alerts, dismissedIds]
  );

  const visibleAlerts = useMemo(() => {
    return activeAlerts.filter((a) => {
      if (filter === 'all') return true;
      if (filter === 'critical') return a.severity === 'critical';
      if (filter === 'kpi') return a.category === 'kpi';
      if (filter === 'inventory') return a.category !== 'kpi';
      return true;
    });
  }, [activeAlerts, filter]);

  if (!open) return null;

  const criticalCount = activeAlerts.filter((a) => a.severity === 'critical').length;
  const warningCount = activeAlerts.filter((a) => a.severity === 'warning').length;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alert-panel-title"
    >
      <button
        type="button"
        aria-label="Close threshold alerts backdrop"
        onClick={onClose}
        className="flex-1 cursor-default"
      />
      <div className="w-full max-w-xl bg-white h-full border-l border-slate-200 flex flex-col overflow-hidden">
        <div className="px-6 py-4 bg-[#0F172A] text-white flex items-start justify-between gap-4 shrink-0">
          <div>
            <p className="text-xs font-mono text-slate-300">
              Active Threshold Monitor · KPI &lt;{config.kpiCriticalPct}% · Stock &lt;{config.stockCriticalMos.toFixed(1)}m
            </p>
            <h2 id="alert-panel-title" className="font-display text-lg font-bold mt-0.5">
              Threshold Breach Notifications
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close threshold alerts panel"
            className="p-2 rounded-md text-slate-300 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary & Controls Strip */}
        <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs font-mono tabular-nums">
            <span className="font-bold text-[#B91C1C]">{criticalCount} Critical</span>
            <span className="text-slate-400"> · </span>
            <span className="font-bold text-[#B45309]">{warningCount} Warning</span>
            {dismissedIds.length > 0 && (
              <button
                type="button"
                onClick={onRestoreDismissed}
                className="ml-3 font-sans text-[#0E4D6B] font-medium hover:underline cursor-pointer"
              >
                Restore {dismissedIds.length} dismissed
              </button>
            )}
          </div>

          {canConfigure && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenConfig();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Configure Thresholds
            </button>
          )}
        </div>

        {/* Filter Bar */}
        <div className="px-6 py-2.5 border-b border-slate-200 flex items-center gap-1.5 shrink-0">
          {(
            [
              ['all', `All (${activeAlerts.length})`],
              ['critical', `Critical (${criticalCount})`],
              ['kpi', 'KPI Breaches'],
              ['inventory', 'Inventory & Stock-Outs'],
            ] as Array<[PanelFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-sm cursor-pointer whitespace-nowrap ${
                filter === key
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Alert Feed */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {!config.enabled ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-semibold text-slate-800">
                Threshold notifications are currently paused.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenConfig();
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#0E4D6B] rounded-md cursor-pointer"
              >
                Enable in Threshold Configuration
              </button>
            </div>
          ) : visibleAlerts.length === 0 ? (
            <div className="py-12 text-center space-y-1.5">
              <CheckCheck className="w-6 h-6 text-[#16A34A] mx-auto" />
              <p className="text-sm font-semibold text-slate-900">
                No active threshold breaches in this category
              </p>
              <p className="text-xs text-slate-500">
                All monitored metrics are within configured boundaries.
              </p>
            </div>
          ) : (
            visibleAlerts.map((alert) => (
              <article
                key={alert.id}
                className={`border rounded-md p-4 space-y-2 ${
                  alert.severity === 'critical'
                    ? 'border-red-200 bg-red-50/35'
                    : 'border-amber-200 bg-amber-50/35'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <AlertTriangle
                      className={`w-3.5 h-3.5 shrink-0 ${
                        alert.severity === 'critical'
                          ? 'text-[#B91C1C]'
                          : 'text-[#B45309]'
                      }`}
                    />
                    <StatusText
                      status={alert.severity === 'critical' ? 'Critical' : 'Watch'}
                    />
                    <span className="text-slate-400">·</span>
                    <span className="font-semibold text-slate-700">{alert.code}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDismissAlert(alert.id)}
                    aria-label={`Dismiss alert for ${alert.title}`}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>

                <h3 className="font-display text-sm font-bold text-slate-900">
                  {alert.title}
                </h3>

                <p className="text-xs font-mono tabular-nums text-slate-800">
                  Current: <strong>{alert.currentValueLabel}</strong> · Rule:{' '}
                  <span className="text-slate-600">{alert.thresholdLabel}</span>
                </p>

                <p className="text-xs text-slate-600 leading-relaxed">{alert.detail}</p>

                <div className="pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2 text-xs">
                  <span className="text-slate-500 truncate">{alert.ownerOrLocation}</span>
                  {(alert.targetType === 'kpi'
                    ? allowedSections.includes('calculator')
                    : allowedSections.includes('inventory')) && (
                    <button
                      type="button"
                      onClick={() => onInspectAlert(alert)}
                      className="inline-flex items-center gap-1 font-semibold text-[#0E4D6B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {alert.targetType === 'kpi' ? 'Inspect Formula' : 'Open Port 360°'}
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
