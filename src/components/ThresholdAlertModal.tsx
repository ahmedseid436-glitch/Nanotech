import { useEffect, useMemo, useState } from 'react';
import { BellRing, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { KpiRecord, StockSku } from '../types/dashboard';
import {
  DEFAULT_THRESHOLD_CONFIG,
  evaluateThresholdAlerts,
  validateThresholdConfig,
  type ThresholdAlertConfig,
} from '../utils/alerts';

interface ThresholdAlertModalProps {
  open: boolean;
  config: ThresholdAlertConfig;
  kpis: KpiRecord[];
  skus: StockSku[];
  onClose: () => void;
  onSave: (nextConfig: ThresholdAlertConfig) => void;
}

export function ThresholdAlertModal({
  open,
  config,
  kpis,
  skus,
  onClose,
  onSave,
}: ThresholdAlertModalProps) {
  const [draft, setDraft] = useState<ThresholdAlertConfig>(config);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setDraft(config);
      setError(null);
    }
  }, [open, config]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const corporateKpis = useMemo(
    () => kpis.filter((k) => k.type === 'CORPORATE'),
    [kpis]
  );

  const previewAlerts = useMemo(
    () => evaluateThresholdAlerts(kpis, skus, draft),
    [kpis, skus, draft]
  );
  const previewCritical = previewAlerts.filter((a) => a.severity === 'critical').length;
  const previewWarning = previewAlerts.filter((a) => a.severity === 'warning').length;

  if (!open) return null;

  const handlePerKpiChange = (code: string, rawVal: string) => {
    const trimmed = rawVal.trim();
    setDraft((prev) => {
      const nextMap = { ...prev.perKpiMinPct };
      if (!trimmed) {
        delete nextMap[code];
      } else {
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed)) {
          nextMap[code] = parsed;
        }
      }
      return { ...prev, perKpiMinPct: nextMap };
    });
    if (error) setError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const validation = validateThresholdConfig(draft);
    if (!validation.valid) {
      setError(validation.error);
      return;
    }
    setError(null);
    onSave(draft);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="threshold-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-lg">
        {/* Header */}
        <div className="px-6 py-4 bg-[#0E4D6B] text-white flex items-start justify-between gap-4 shrink-0">
          <div>
            <p className="text-xs font-mono text-sky-100 flex items-center gap-1.5">
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Real-Time Threshold Governance
            </p>
            <h2 id="threshold-modal-title" className="font-display text-lg font-bold mt-0.5">
              Threshold Alert Configuration
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close threshold alert configuration modal"
            className="p-2 rounded-md text-sky-100 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Master Toggle + Live Preview Strip */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-50 border border-slate-200 rounded-md p-4">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="mt-0.5 w-4 h-4 accent-[#C81E24]"
              />
              <div>
                <span className="text-sm font-semibold text-slate-900 block">
                  Enable Critical Boundary Notifications
                </span>
                <span className="text-xs text-slate-600">
                  Alert senior leadership immediately when KPI achievements or SKU stock MOS cross thresholds
                </span>
              </div>
            </label>

            <div className="shrink-0 text-xs font-mono tabular-nums sm:text-right">
              <p className="text-slate-500">Live Rule Impact</p>
              <p className="mt-0.5 font-semibold">
                <span className="text-[#B91C1C]">{previewCritical} Critical</span>
                <span className="text-slate-400"> · </span>
                <span className="text-[#B45309]">{previewWarning} Warning</span>
              </p>
            </div>
          </div>

          {/* Section 1: Global KPI Achievement Thresholds */}
          <fieldset disabled={!draft.enabled} className="space-y-3 disabled:opacity-50">
            <legend className="font-display text-sm font-bold text-slate-900">
              1. Corporate KPI Achievement Boundaries (K1–K10)
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="cfg-kpi-critical"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Critical Escalation Boundary (% Achievement)
                </label>
                <input
                  id="cfg-kpi-critical"
                  type="number"
                  min={10}
                  max={99}
                  step={1}
                  value={draft.kpiCriticalPct}
                  onChange={(e) => {
                    setDraft((prev) => ({
                      ...prev,
                      kpiCriticalPct: Number(e.target.value),
                    }));
                    if (error) setError(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md bg-white text-slate-900"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Triggers Critical alert if any Corporate KPI falls below this %.
                </p>
              </div>

              <div>
                <label
                  htmlFor="cfg-kpi-watch"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Watch Warning Boundary (% Achievement)
                </label>
                <input
                  id="cfg-kpi-watch"
                  type="number"
                  min={15}
                  max={100}
                  step={1}
                  value={draft.kpiWatchPct}
                  onChange={(e) => {
                    setDraft((prev) => ({
                      ...prev,
                      kpiWatchPct: Number(e.target.value),
                    }));
                    if (error) setError(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md bg-white text-slate-900"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Triggers Warning alert between Critical and Watch thresholds.
                </p>
              </div>
            </div>

            {/* Per-KPI Custom Critical Boundary Overrides */}
            <div className="pt-2">
              <p className="text-xs font-semibold text-slate-700 mb-2">
                Specific KPI Critical Overrides (Optional — leave blank to use global {draft.kpiCriticalPct}%)
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {corporateKpis.map((kpi) => {
                  const customVal = draft.perKpiMinPct[kpi.code];
                  return (
                    <div
                      key={kpi.code}
                      className="border border-slate-200 rounded-md p-2 bg-slate-50/60"
                    >
                      <label
                        htmlFor={`cfg-override-${kpi.code}`}
                        className="flex items-center justify-between text-[11px] font-mono text-slate-700 mb-1"
                        title={kpi.name}
                      >
                        <span className="font-bold text-slate-900">{kpi.code}</span>
                        <span className="text-slate-500">Now {kpi.achievementPct ?? 0}%</span>
                      </label>
                      <input
                        id={`cfg-override-${kpi.code}`}
                        type="number"
                        min={10}
                        max={100}
                        step={1}
                        placeholder={`${draft.kpiCriticalPct}%`}
                        value={customVal ?? ''}
                        onChange={(e) => handlePerKpiChange(kpi.code, e.target.value)}
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 rounded-sm bg-white text-slate-900"
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </fieldset>

          {/* Section 2: Inventory Stock-Out & Expiry Boundaries */}
          <fieldset
            disabled={!draft.enabled}
            className="space-y-3 pt-4 border-t border-slate-200 disabled:opacity-50"
          >
            <legend className="font-display text-sm font-bold text-slate-900">
              2. Inventory Stock-Out &amp; Expiry Risk Boundaries
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label
                  htmlFor="cfg-stock-critical"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Critical Stock-Out MOS (Months)
                </label>
                <input
                  id="cfg-stock-critical"
                  type="number"
                  min={0.2}
                  max={10}
                  step={0.1}
                  value={draft.stockCriticalMos}
                  onChange={(e) => {
                    setDraft((prev) => ({
                      ...prev,
                      stockCriticalMos: Number(e.target.value),
                    }));
                    if (error) setError(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md bg-white text-slate-900"
                />
                <p className="text-[11px] text-slate-500 mt-1">Default: &lt; 2.0 mo SOH</p>
              </div>

              <div>
                <label
                  htmlFor="cfg-stock-watch"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Policy Min Watch MOS (Months)
                </label>
                <input
                  id="cfg-stock-watch"
                  type="number"
                  min={0.5}
                  max={18}
                  step={0.5}
                  value={draft.stockWatchMos}
                  onChange={(e) => {
                    setDraft((prev) => ({
                      ...prev,
                      stockWatchMos: Number(e.target.value),
                    }));
                    if (error) setError(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md bg-white text-slate-900"
                />
                <p className="text-[11px] text-slate-500 mt-1">Policy Min: 5.0 mo</p>
              </div>

              <div>
                <label
                  htmlFor="cfg-expiry-limit"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Portfolio Expiry Alert Limit
                </label>
                <input
                  id="cfg-expiry-limit"
                  type="number"
                  min={1}
                  max={100}
                  step={1}
                  value={draft.expiryAlertLimit}
                  onChange={(e) => {
                    setDraft((prev) => ({
                      ...prev,
                      expiryAlertLimit: Number(e.target.value),
                    }));
                    if (error) setError(null);
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-md bg-white text-slate-900"
                />
                <p className="text-[11px] text-slate-500 mt-1">Current portfolio: 21 alerts</p>
              </div>
            </div>

            <label className="flex items-center gap-2.5 pt-1 text-xs font-medium text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={draft.notifyOnZeroBranchStockout}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    notifyOnZeroBranchStockout: e.target.checked,
                  }))
                }
                className="w-4 h-4 accent-[#C81E24]"
              />
              <span>
                Notify immediately when any regional branch reaches 0 SOH (e.g., Dire Dawa, Bahir Dar, Adama, Hawassa, Dessie)
              </span>
            </label>
          </fieldset>

          {error && (
            <p role="alert" className="text-xs font-semibold text-[#B91C1C]">
              {error}
            </p>
          )}

          {/* Footer Buttons */}
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setDraft(DEFAULT_THRESHOLD_CONFIG);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Defaults
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md cursor-pointer whitespace-nowrap"
              >
                <BellRing className="w-3.5 h-3.5" />
                Save Alert Rules
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
