import { useEffect, useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import type { KpiFormulaSpec } from '../types/dashboard';
import { evaluateKpiFormula } from '../utils/analytics';
import type { AItemStockoutAutoSummary } from '../utils/nationalMonitoring';
import { getStatusColorHex, StatusText } from './StatusText';
import { AnimatedAchievementBar, AnimatedMetricValue } from './AnimatedAchievementBar';

interface KpiFormulaEngineProps {
  specs: KpiFormulaSpec[];
  selectedCode: string;
  onSelectCode: (code: string) => void;
  onApplyToDashboard: (code: string, formattedActual: string) => void;
  aItemSummary?: AItemStockoutAutoSummary;
  canApplyToDashboard?: boolean;
  isAdmin?: boolean;
}

export function KpiFormulaEngine({
  specs,
  selectedCode,
  onSelectCode,
  onApplyToDashboard,
  aItemSummary,
  canApplyToDashboard = false,
  isAdmin = false,
}: KpiFormulaEngineProps) {
  const activeSpec = specs.find((s) => s.code === selectedCode) ?? specs[0];

  const [inputValues, setInputValues] = useState<Record<string, number>>(() =>
    Object.fromEntries(activeSpec.inputs.map((i) => [i.key, i.defaultValue]))
  );
  const [aItemChecks, setAItemChecks] = useState<{ ec: 0 | 1; condom: 0 | 1; skit: 0 | 1 }>({
    ec: 0,
    condom: 1,
    skit: 0,
  });
  const [appliedBanner, setAppliedBanner] = useState<string | null>(null);

  useEffect(() => {
    if (activeSpec.code === 'K1' && aItemSummary) {
      const byCat = Object.fromEntries(
        aItemSummary.categories.map((c) => [c.category, c])
      );
      setInputValues({
        ecDos: byCat.EC?.totalDosDays ?? 0,
        condomDos: byCat.Condom?.totalDosDays ?? 0,
        skitDos: byCat['S-Kit']?.totalDosDays ?? 0,
      });
      setAItemChecks({
        ec: (byCat.EC?.sixMonthScore ?? 0) as 0 | 1,
        condom: (byCat.Condom?.sixMonthScore ?? 1) as 0 | 1,
        skit: (byCat['S-Kit']?.sixMonthScore ?? 0) as 0 | 1,
      });
    } else {
      setInputValues(
        Object.fromEntries(activeSpec.inputs.map((i) => [i.key, i.defaultValue]))
      );
    }
    setAppliedBanner(null);
  }, [activeSpec.code]);

  const result = evaluateKpiFormula(activeSpec, inputValues);
  const statusColor = getStatusColorHex(result.status);

  const handleReset = () => {
    setInputValues(
      Object.fromEntries(activeSpec.inputs.map((i) => [i.key, i.defaultValue]))
    );
    setAppliedBanner(null);
  };

  const handleApply = () => {
    onApplyToDashboard(activeSpec.code, result.formattedActual);
    setAppliedBanner(
      `${activeSpec.code} updated to ${result.formattedActual} (${result.achievementPct}% Ach · ${result.status}) across live dashboard.`
    );
  };

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 pb-5 border-b border-slate-200">
          <div>
            {isAdmin && (
              <p className="text-xs font-mono text-[#0E4D6B] font-semibold">
                Objective KPI Formula Engine · Pre-Submission Verification
              </p>
            )}
            <h1 className="font-display text-xl font-bold text-slate-900 mt-1">
              Standard Corporate KPIs Calculator &amp; Formula Reference (K1–K10)
            </h1>
            {isAdmin && (
              <p className="text-xs text-slate-500 mt-1">
                Select any Corporate KPI to inspect its mathematical fraction diagram, authoritative ERP/log rules, SLA threshold zone, and test what-if recovery scenarios.
              </p>
            )}
          </div>

          <div className="w-full lg:w-[440px] shrink-0">
            <label
              htmlFor="formula-kpi-select"
              className="block text-xs font-semibold text-slate-700 mb-1.5"
            >
              Select Corporate KPI Indicator
            </label>
            <select
              id="formula-kpi-select"
              value={activeSpec.code}
              onChange={(e) => onSelectCode(e.target.value)}
              className="w-full px-3 pr-8 py-2.5 text-xs font-medium border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:border-[#0E4D6B]"
            >
              {specs.map((spec) => (
                <option key={spec.code} value={spec.code}>
                  {spec.code} · {spec.title}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 1-Click K1-K10 Quick Switcher */}
        <div
          role="group"
          aria-label="Quick select Corporate KPI K1 to K10"
          className="flex flex-wrap items-center gap-1.5"
        >
          {specs.map((spec) => {
            const isCurrent = spec.code === activeSpec.code;
            return (
              <button
                key={spec.code}
                type="button"
                onClick={() => onSelectCode(spec.code)}
                className={`px-3 py-1.5 text-xs font-mono font-semibold rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                  isCurrent
                    ? 'bg-[#0E4D6B] border-[#0E4D6B] text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
                }`}
              >
                {spec.code}
              </button>
            );
          })}
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left 7 Cols: Formula Fraction Diagram, Methodology & Inputs */}
          <div className="xl:col-span-7 space-y-5">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                {activeSpec.code} · {activeSpec.title}
              </h2>
              <div className="flex flex-wrap items-center gap-2 mt-0.5">
                <p className="text-xs font-mono text-slate-500">
                  {activeSpec.department} · Corporate · SLA {activeSpec.slaLabel}
                </p>
                {activeSpec.code === 'K1' && (
                  <span className="px-2 py-0.5 text-[11px] font-mono font-semibold bg-sky-50 text-[#0E4D6B] border border-sky-200 rounded-sm">
                    Auto DOS &gt; 0d · Target in Days
                  </span>
                )}
                {activeSpec.code === 'K3' && (
                  <span className="px-2 py-0.5 text-[11px] font-mono font-semibold bg-red-50 text-[#9E1419] border border-red-200 rounded-sm">
                    Monthly Calculation
                  </span>
                )}
              </div>
            </div>

            {/* Mathematical Fraction Diagram */}
            <div className="bg-slate-50 border border-slate-200 rounded-md p-5 space-y-4">
              <div className="flex flex-wrap items-center gap-3 font-mono text-xs sm:text-sm text-slate-900">
                <span className="font-semibold text-[#0E4D6B]">{activeSpec.formulaLeft}</span>
                <div className="inline-flex flex-col items-center bg-white border border-slate-200 rounded-sm px-4 py-2">
                  <span className="pb-1.5 border-b border-slate-900 font-medium text-center">
                    {activeSpec.numeratorLabel}
                  </span>
                  <span className="pt-1.5 font-medium text-slate-700 text-center">
                    {activeSpec.denominatorLabel}
                  </span>
                </div>
                {activeSpec.multiplierText && (
                  <span className="font-semibold text-slate-900">{activeSpec.multiplierText}</span>
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 font-mono text-xs text-slate-800">
                <span className="font-semibold text-slate-500">Live Substitution: </span>
                <span className="font-semibold">{result.liveSubstitution}</span>
              </div>
            </div>

            {/* Achievement & Threshold Rule Box */}
            <div className="bg-slate-50/70 border border-slate-200 rounded-md p-4 space-y-1.5 font-mono text-xs">
              <p className="text-[#0E4D6B] font-semibold">{activeSpec.achievementRuleText}</p>
              <p className="text-slate-600">{activeSpec.thresholdRuleText}</p>
            </div>

            {/* Authoritative Source & Scope */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-b border-slate-200 py-4 text-xs">
              <div>
                <p className="font-mono text-[11px] text-slate-500 font-semibold">
                  Authoritative Source System / Log
                </p>
                <p className="font-semibold text-slate-900 mt-1">{activeSpec.sourceSystem}</p>
              </div>
              <div>
                <p className="font-mono text-[11px] text-slate-500 font-semibold">
                  Methodology Scope &amp; Exclusion Rule
                </p>
                <p className="text-slate-600 mt-1 leading-relaxed">
                  {activeSpec.methodologyScope}
                </p>
              </div>
            </div>

            {/* Live Input Controls */}
            <div
              className={`grid grid-cols-1 gap-4 ${
                activeSpec.inputs.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
              }`}
            >
              {activeSpec.inputs.map((inp) => {
                const val = inputValues[inp.key] ?? inp.defaultValue;
                return (
                  <div key={inp.key} className="space-y-1.5">
                    <label
                      htmlFor={`formula-input-${inp.key}`}
                      className="block text-xs font-semibold text-slate-800"
                    >
                      {inp.label} ({inp.unit})
                    </label>
                    <input
                      id={`formula-input-${inp.key}`}
                      type="number"
                      min={inp.min}
                      max={inp.max}
                      step={inp.step}
                      value={val}
                      onChange={(e) => {
                        const next = parseFloat(e.target.value);
                        setInputValues((prev) => ({
                          ...prev,
                          [inp.key]: Number.isFinite(next) ? next : 0,
                        }));
                        setAppliedBanner(null);
                      }}
                      className="w-full px-3 py-2.5 text-sm font-mono tabular-nums font-semibold border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:border-[#0E4D6B]"
                    />
                  </div>
                );
              })}
            </div>

            {activeSpec.code === 'K1' && (
              <div className="bg-sky-50/70 border border-sky-200 rounded-md p-4 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-[#0E4D6B]">
                      3 A-Item Coverage Rule (≥6 months = 1, &lt;6 months = 0) &amp; Live DOS &gt; 0d
                    </p>
                    <p className="text-[11px] text-slate-600 mt-0.5">
                      Formula: ({aItemChecks.ec} + {aItemChecks.condom} + {aItemChecks.skit}) ÷ 3 × 100 ={' '}
                      <strong className="font-mono text-slate-900">
                        {(((aItemChecks.ec + aItemChecks.condom + aItemChecks.skit) / 3) * 100).toFixed(1)}%
                      </strong>
                    </p>
                  </div>
                  {aItemSummary && (
                    <button
                      type="button"
                      onClick={() => {
                        const byCat = Object.fromEntries(
                          aItemSummary.categories.map((c) => [c.category, c])
                        );
                        setInputValues({
                          ecDos: byCat.EC?.totalDosDays ?? 0,
                          condomDos: byCat.Condom?.totalDosDays ?? 0,
                          skitDos: byCat['S-Kit']?.totalDosDays ?? 0,
                        });
                        setAItemChecks({
                          ec: (byCat.EC?.sixMonthScore ?? 0) as 0 | 1,
                          condom: (byCat.Condom?.sixMonthScore ?? 1) as 0 | 1,
                          skit: (byCat['S-Kit']?.sixMonthScore ?? 0) as 0 | 1,
                        });
                        setAppliedBanner(null);
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded cursor-pointer"
                    >
                      Sync Live DOS &gt; 0d ({aItemSummary.formattedDaysActual})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      { key: 'ec', label: 'EC' },
                      { key: 'condom', label: 'Condom' },
                      { key: 'skit', label: 'S-Kit' },
                    ] as const
                  ).map((item) => {
                    const val = aItemChecks[item.key];
                    return (
                      <div
                        key={item.key}
                        className="bg-white border border-slate-200 rounded p-2 flex items-center justify-between gap-2"
                      >
                        <span className="font-semibold text-slate-800">{item.label}</span>
                        <div className="inline-flex rounded overflow-hidden border border-slate-300">
                          <button
                            type="button"
                            onClick={() => setAItemChecks((p) => ({ ...p, [item.key]: 1 }))}
                            className={`px-2 py-0.5 text-[10px] font-mono font-bold cursor-pointer ${
                              val === 1 ? 'bg-[#16A34A] text-white' : 'bg-white text-slate-600'
                            }`}
                          >
                            1 (≥6m)
                          </button>
                          <button
                            type="button"
                            onClick={() => setAItemChecks((p) => ({ ...p, [item.key]: 0 }))}
                            className={`px-2 py-0.5 text-[10px] font-mono font-bold cursor-pointer ${
                              val === 0 ? 'bg-[#C81E24] text-white' : 'bg-white text-slate-600'
                            }`}
                          >
                            0 (&lt;6m)
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Right 5 Cols: Computed Output & Visual SLA Threshold Zone Gauge */}
          <div className="xl:col-span-5 bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <span className="font-mono text-xs font-semibold text-slate-600">
                Computed {activeSpec.code} Output
              </span>
              <StatusText status={result.status} className="text-xs" />
            </div>

            <div className="space-y-2.5">
              <p
                className="font-mono tabular-nums text-4xl font-bold"
                style={{ color: statusColor }}
              >
                <AnimatedMetricValue value={result.achievementPct} suffix="% Ach" />
              </p>
              <AnimatedAchievementBar
                percentage={result.achievementPct}
                status={result.status}
                updateKey={`${activeSpec.code}|${result.formattedActual}`}
                heightClass="h-2"
                ariaLabel={`${activeSpec.code} computed achievement progress`}
              />
              <p className="font-mono tabular-nums text-sm font-semibold text-slate-800">
                Actual: {result.formattedActual} · Target: {activeSpec.slaLabel}
              </p>
            </div>

            {/* Visual SLA Threshold Zone Gauge */}
            <div className="bg-white border border-slate-200 rounded-md p-4 space-y-3">
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                <span>Visual SLA Threshold Zone Gauge</span>
                <span>SLA {activeSpec.slaLabel}</span>
              </div>

              <div className="relative pt-3 pb-2">
                <div
                  className="h-3.5 w-full rounded-xs overflow-hidden flex border border-slate-300"
                  aria-hidden="true"
                >
                  {activeSpec.direction === 'lower_better' ? (
                    <>
                      <div className="w-[30%] bg-emerald-100" />
                      <div className="w-[25%] bg-amber-100" />
                      <div className="w-[45%] bg-red-100" />
                    </>
                  ) : (
                    <>
                      <div className="w-[65%] bg-red-100" />
                      <div className="w-[20%] bg-amber-100" />
                      <div className="w-[15%] bg-emerald-100" />
                    </>
                  )}
                </div>

                {/* Live Computed Marker */}
                <div
                  className="absolute top-1.5 -translate-x-1/2 flex flex-col items-center transition-all duration-200"
                  style={{ left: `${result.gaugePositionPct}%` }}
                >
                  <div
                    className="w-3.5 h-6 rounded-xs border-2 border-white shadow-xs"
                    style={{ backgroundColor: statusColor }}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                <span className="font-semibold text-slate-900">
                  Computed: {result.formattedActual}
                </span>
                <span className="text-slate-500">{activeSpec.baselineText}</span>
              </div>
            </div>

            {/* Scenario Action Buttons */}
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {canApplyToDashboard && (
                <button
                  type="button"
                  onClick={handleApply}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md transition-colors whitespace-nowrap cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  Apply to Dashboard Scenario
                </button>
              )}
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>

            {appliedBanner && (
              <p role="status" className="text-xs font-medium text-[#15803D]">
                {appliedBanner}
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
