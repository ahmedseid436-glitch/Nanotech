import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Pencil,
  Radio,
  RefreshCw,
  RotateCcw,
} from 'lucide-react';
import type {
  DatasetPeriod,
  KpiRecord,
  KpiType,
  MonthlySpendPoint,
  MonthlyTrajectoryPoint,
  NavSection,
  ProcurementOrder,
  RoutineTaskRecord,
  StockSku,
  WorkspaceActivityEntry,
} from '../types/dashboard';
import {
  CRITICAL_MOS_THRESHOLD,
  computeExecutiveSummary,
  computeStockoutMetrics,
  getSkuStockoutStats,
  summarizeMonthlySpend,
} from '../utils/analytics';
import { CorporateKpiChart } from './charts/CorporateKpiChart';
import { MonthlySpendTrendsChart } from './charts/MonthlySpendTrendsChart';
import { TrajectoryChart } from './charts/TrajectoryChart';
import { StatusText } from './StatusText';
import { AnimatedAchievementBar, AnimatedMetricValue } from './AnimatedAchievementBar';

interface ExecutiveOverviewProps {
  kpis: KpiRecord[];
  skus: StockSku[];
  orders: ProcurementOrder[];
  trajectory: MonthlyTrajectoryPoint[];
  monthlySpend?: MonthlySpendPoint[];
  tasks: RoutineTaskRecord[];
  datasetPeriod: DatasetPeriod;
  onChangeDataset: (period: DatasetPeriod) => void;
  onSelectSku: (skuId: string) => void;
  onOpenKpiBreakdown: (code: string) => void;
  onOpenKpiCalculator: (code: string) => void;
  onOpenUpdateStatus: (code: string) => void;
  onToggleApproval: (code: string) => void;
  onNavigate: (section: NavSection) => void;
  onOpenOrientation?: () => void;
  onManageSpend?: () => void;
  onSyncNov2026Ref?: () => void;
  onClearAllData?: () => void;
  hasUserEdits?: boolean;
  isAdmin?: boolean;
  readOnly?: boolean;
  allowedSections?: NavSection[];
  recentActivity?: WorkspaceActivityEntry[];
  sseConnected?: boolean;
  syncVersion?: number;
}

export function ExecutiveOverview({
  kpis,
  skus,
  orders,
  trajectory,
  monthlySpend = [],
  tasks,
  onSelectSku,
  onOpenKpiBreakdown,
  onOpenKpiCalculator,
  onOpenUpdateStatus,
  onToggleApproval,
  onNavigate,
  onOpenOrientation,
  onManageSpend,
  onSyncNov2026Ref,
  onClearAllData,
  hasUserEdits = false,
  isAdmin = false,
  readOnly = false,
  allowedSections = ['overview', 'inventory', 'kpis', 'calculator', 'smt'],
  recentActivity = [],
  sseConnected = false,
  syncVersion = 1,
}: ExecutiveOverviewProps) {
  const [cardGroup, setCardGroup] = useState<'ALL' | KpiType>('CORPORATE');
  const [recentlyUpdatedCodes, setRecentlyUpdatedCodes] = useState<Record<string, boolean>>({});
  const prevKpiSignaturesRef = useRef<Record<string, string>>({});
  const updateTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const prev = prevKpiSignaturesRef.current;
    const isInitialPopulation = Object.keys(prev).length === 0;
    const changedCodes: string[] = [];

    for (const k of kpis) {
      const sig = `${k.actualRaw}|${k.achievementPct ?? 'null'}|${k.status}`;
      if (!isInitialPopulation && prev[k.code] !== undefined && prev[k.code] !== sig) {
        changedCodes.push(k.code);
      }
      prev[k.code] = sig;
    }

    if (changedCodes.length > 0) {
      setRecentlyUpdatedCodes((curr) => {
        const next = { ...curr };
        for (const code of changedCodes) {
          next[code] = true;
        }
        return next;
      });

      for (const code of changedCodes) {
        if (updateTimersRef.current[code]) {
          window.clearTimeout(updateTimersRef.current[code]);
        }
        updateTimersRef.current[code] = window.setTimeout(() => {
          setRecentlyUpdatedCodes((curr) => {
            if (!curr[code]) return curr;
            const next = { ...curr };
            delete next[code];
            return next;
          });
        }, 1600);
      }
    }
  }, [kpis]);

  useEffect(() => {
    return () => {
      for (const timer of Object.values(updateTimersRef.current)) {
        window.clearTimeout(timer);
      }
    };
  }, []);

  const canOpen = (section: NavSection) => allowedSections.includes(section);
  const summary = computeExecutiveSummary(kpis);
  const stockoutMetrics = computeStockoutMetrics(skus);
  const highRiskSkus = skus.filter((s) => s.nationalMos < CRITICAL_MOS_THRESHOLD);
  const totalExpiryAlerts = skus.reduce((acc, s) => acc + s.expiryAlertsCount, 0);
  const dailyTasks = tasks.filter((t) => t.cadence === 'Daily');
  const completedDaily = dailyTasks.filter((t) => t.completed).length;

  const kpiMap = Object.fromEntries(kpis.map((k) => [k.code, k]));
  const scoredCorporateCount = kpis.filter(
    (k) => k.type === 'CORPORATE' && k.achievementPct !== null
  ).length;
  const scoredTotalCount = kpis.filter((k) => k.achievementPct !== null).length;
  const verifiedCount = kpis.filter((k) => k.approval === 'Verified & Approved').length;

  const atPortOrCentralWh = orders.filter((o) => o.stageIndex >= 3 && o.stageIndex < 5).length;
  const activeOrdersCount = orders.filter((o) => o.stageIndex < 5).length;
  const portPct =
    orders.length > 0 ? Math.round((atPortOrCentralWh / orders.length) * 100) : 0;
  const nextArrivalOrder = orders.find((o) => o.stageIndex < 5) ?? orders[0] ?? null;
  const spendSummary = summarizeMonthlySpend(monthlySpend, orders);

  const regulatoryAtRiskCount = ['K6', 'K7', 'K8', 'K16', 'K17'].filter(
    (code) => kpiMap[code]?.status === 'At Risk'
  ).length;

  const visibleCards = kpis.filter((k) => (cardGroup === 'ALL' ? true : k.type === cardGroup));

  const corporateMeanBarStatus =
    scoredCorporateCount === 0
      ? 'Pending'
      : summary.corporateMeanPct >= 85
      ? 'On Track'
      : summary.corporateMeanPct >= 70
      ? 'Watch'
      : 'At Risk';

  const formatMetricValue = (code: string) => {
    const item = kpiMap[code];
    if (!item || item.status === 'Pending') return 'Pending';
    return item.actualRaw;
  };

  return (
    <div className="space-y-6">
      {/* Executive Header Strip */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="bg-[#C81E24] text-white px-6 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="max-w-2xl">
            {isAdmin && (
              <p className="text-xs text-red-100 font-medium">
                DKT Ethiopia · Senior Management Team Executive Dashboard · Operations Department
              </p>
            )}
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight mt-1 text-balance">
              Operations &amp; Stock Status Scorecard (YTD 2026)
            </h1>
            {isAdmin && (
              <p className="text-xs sm:text-sm text-red-50/90 mt-1.5">
                Click any KPI card below for historical 2026 data points, Q1–Q4 2027 quarterly forecasts, and verified source citations.
              </p>
            )}
          </div>

          {isAdmin && (
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {onOpenOrientation && (
                <button
                  type="button"
                  onClick={onOpenOrientation}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#9E1419] bg-white hover:bg-red-50 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  SMT Orientation Guide
                </button>
              )}
              {!readOnly && onSyncNov2026Ref && (
                <button
                  type="button"
                  onClick={onSyncNov2026Ref}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Sync Nov 2026 Ref
                </button>
              )}
              {!readOnly && hasUserEdits && onClearAllData && (
                <button
                  type="button"
                  onClick={onClearAllData}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-[#9E1419] hover:bg-[#7F1D1D] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Reset Clean Workspace
                </button>
              )}
            </div>
          )}
        </div>

        {/* 4-Column Corporate Executive KPI Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5 flex flex-col justify-between gap-2.5">
            <div>
              <p className="text-xs font-medium text-slate-500">Corporate KPI Record (K1–K10)</p>
              <p className="font-mono tabular-nums text-3xl font-bold text-slate-900 mt-1">
                {scoredCorporateCount > 0 ? (
                  <AnimatedMetricValue
                    value={summary.corporateMeanPct}
                    decimals={1}
                    suffix="%"
                  />
                ) : (
                  'Pending'
                )}
              </p>
            </div>
            <div className="space-y-1.5">
              <AnimatedAchievementBar
                percentage={scoredCorporateCount > 0 ? summary.corporateMeanPct : null}
                status={corporateMeanBarStatus}
                updateKey={`${scoredCorporateCount}|${summary.corporateMeanPct}`}
                ariaLabel="Corporate KPI mean achievement"
              />
              <p className="text-xs text-slate-600">
                {scoredTotalCount} of {summary.allTotal} KPIs entered · {verifiedCount} verified with source
              </p>
            </div>
          </div>

          <div className="p-5 flex flex-col justify-between gap-2.5">
            <div>
              <p className="text-xs font-medium text-slate-500">Corporate KPIs On Track</p>
              <p className="font-mono tabular-nums text-3xl font-bold text-[#15803D] mt-1">
                <AnimatedMetricValue value={summary.corporateOnTrack} /> / {summary.corporateTotal}
              </p>
            </div>
            <div className="space-y-1.5">
              <AnimatedAchievementBar
                percentage={
                  summary.corporateTotal > 0
                    ? Math.round((summary.corporateOnTrack / summary.corporateTotal) * 100)
                    : 0
                }
                colorHex="#16A34A"
                updateKey={`${summary.corporateOnTrack}|${scoredCorporateCount}`}
                ariaLabel="Corporate KPIs on track share"
              />
              <p className="text-xs text-slate-600">
                {summary.allOnTrack} of {summary.allTotal} across Corporate &amp; Process indicators
              </p>
            </div>
          </div>

          <div className="p-5 flex flex-col justify-between gap-2.5">
            <div>
              <p className="text-xs font-medium text-slate-500">Corporate KPIs on Watch</p>
              <p className="font-mono tabular-nums text-3xl font-bold text-[#B45309] mt-1">
                <AnimatedMetricValue value={summary.corporateWatch} /> / {summary.corporateTotal}
              </p>
            </div>
            <div className="space-y-1.5">
              <AnimatedAchievementBar
                percentage={
                  summary.corporateTotal > 0
                    ? Math.round((summary.corporateWatch / summary.corporateTotal) * 100)
                    : 0
                }
                colorHex="#D97706"
                updateKey={`${summary.corporateWatch}|${summary.allPending}`}
                ariaLabel="Corporate KPIs on watch share"
              />
              <p className="text-xs text-slate-600">
                {summary.allPending} indicators awaiting verified YTD 2026 actuals
              </p>
            </div>
          </div>

          <div className="p-5 flex flex-col justify-between gap-2.5">
            <div>
              <p className="text-xs font-medium text-slate-500">Corporate KPIs At Risk</p>
              <p className="font-mono tabular-nums text-3xl font-bold text-[#B91C1C] mt-1">
                <AnimatedMetricValue value={summary.corporateAtRisk} /> / {summary.corporateTotal}
              </p>
            </div>
            <div className="space-y-1.5">
              <AnimatedAchievementBar
                percentage={
                  summary.corporateTotal > 0
                    ? Math.round((summary.corporateAtRisk / summary.corporateTotal) * 100)
                    : 0
                }
                colorHex="#DC2626"
                updateKey={`${summary.corporateAtRisk}|${completedDaily}`}
                ariaLabel="Corporate KPIs at risk share"
              />
              <p className="text-xs text-slate-600">
                {completedDaily}/{dailyTasks.length} daily operational checks verified
              </p>
            </div>
          </div>
        </div>

        {/* 48-Hour Validation & Priority Rollout Strip (Admin Banner Metadata + Ledger Link) */}
        {(isAdmin || canOpen('kpis')) && (
          <div className="bg-slate-50 border-t border-slate-200 px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-700">
            <div className="flex items-center gap-2">
              {isAdmin && (
                <>
                  <Clock className="w-3.5 h-3.5 text-[#C81E24] shrink-0" />
                  <span>
                    <strong>YTD 2026 Live (Nov 2026 Ref):</strong> Consolidated across Logistics, Procurement, Regulatory &amp; MIS/IT · Priority SMT Access active for <strong>Aditya</strong> &amp; <strong>Joe</strong>.
                  </span>
                </>
              )}
            </div>
            <div className="flex items-center gap-4 shrink-0">
              {isAdmin && (
                <span className="inline-flex items-center gap-1.5 text-slate-600 font-mono text-[11px]">
                  <Radio
                    className={`w-3.5 h-3.5 ${
                      sseConnected ? 'text-[#16A34A]' : 'text-slate-400'
                    }`}
                  />
                  {sseConnected ? `Live Team Sync v${syncVersion}` : 'Offline Cache'}
                </span>
              )}
              {canOpen('kpis') && (
                <button
                  type="button"
                  onClick={() => onNavigate('kpis')}
                  className="font-semibold text-[#0E4D6B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Open Full 20-KPI Ledger →
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Live Team Sync Feed Strip (Displayed whenever end users update stock, shipments, tasks, or KPIs) */}
      {recentActivity.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
            <h2 className="font-display text-xs font-bold uppercase tracking-wide text-slate-700">
              Recent Live Team Updates (Auto-Synced)
            </h2>
            <span className="font-mono text-[11px] text-slate-500">
              Latest {Math.min(4, recentActivity.length)} actions
            </span>
          </div>
          <ul className="divide-y divide-slate-100 mt-1">
            {recentActivity.slice(0, 4).map((entry) => (
              <li
                key={entry.id}
                className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <span className="text-slate-700">
                  <strong className="text-slate-900">{entry.displayName}</strong> — {entry.action}
                </span>
                <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                  {new Date(entry.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Interactive Clickable KPI Cards Grid (Opens Detailed Historical & Quarterly Forecast Modal) */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              KPI Scorecard Breakdown &amp; Quarterly Forecasts (K1–K20)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Click any KPI card to inspect 2026 historical data points, Q1–Q4 2027 quarterly forecasts, and verifiable sources.
            </p>
          </div>

          <div
            role="group"
            aria-label="KPI card group filter"
            className="inline-flex items-center p-1 bg-slate-100 rounded-md w-fit shrink-0"
          >
            {(
              [
                ['CORPORATE', 'Corporate (K1–K10)'],
                ['PROCESS', 'Process (K11–K20)'],
                ['ALL', 'All 20 KPIs'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setCardGroup(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap cursor-pointer ${
                  cardGroup === key
                    ? 'bg-white text-slate-900 font-semibold shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5 mt-4">
          {visibleCards.map((kpi) => {
            const isPending = kpi.status === 'Pending';
            const isRecentlyUpdated = Boolean(recentlyUpdatedCodes[kpi.code]);
            const borderAccent =
              kpi.status === 'On Track'
                ? 'border-emerald-200 hover:border-emerald-400'
                : kpi.status === 'Watch'
                ? 'border-amber-200 hover:border-amber-400'
                : kpi.status === 'At Risk'
                ? 'border-red-200 hover:border-red-400'
                : 'border-slate-200 hover:border-[#0E4D6B]';

            return (
              <div
                key={kpi.code}
                role="button"
                tabIndex={0}
                onClick={() => onOpenKpiBreakdown(kpi.code)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenKpiBreakdown(kpi.code);
                  }
                }}
                aria-label={`Inspect historical data and quarterly forecasts for ${kpi.code} ${kpi.name}`}
                className={`text-left rounded-md border ${borderAccent} ${
                  isRecentlyUpdated
                    ? 'bg-sky-50/30 ring-1 ring-[#0E4D6B]/30'
                    : 'bg-white'
                } p-4 flex flex-col justify-between gap-3 transition-[border-color,background-color,box-shadow] duration-300 cursor-pointer focus:outline-none focus:ring-2 focus:ring-[#0E4D6B]/40`}
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-bold text-[#0E4D6B]">
                      {kpi.code}
                      {isRecentlyUpdated && (
                        <span className="ml-1.5 font-sans text-[10px] font-semibold text-[#0E4D6B] animate-kpi-settle">
                          · Updated
                        </span>
                      )}
                    </span>
                    <StatusText status={kpi.status} className="text-[11px]" />
                  </div>
                  <h3 className="font-display font-semibold text-xs text-slate-900 leading-snug line-clamp-2 min-h-[32px]">
                    {kpi.name}
                  </h3>
                </div>

                <div className="space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span
                      className={`font-mono tabular-nums text-xl font-bold ${
                        isPending ? 'text-slate-400' : 'text-slate-900'
                      } ${isRecentlyUpdated ? 'animate-kpi-settle' : ''}`}
                    >
                      {isPending ? 'Pending' : kpi.actualRaw}
                    </span>
                    <span className="font-mono tabular-nums text-xs font-semibold text-slate-600">
                      {kpi.achievementPct !== null ? (
                        <AnimatedMetricValue value={kpi.achievementPct} suffix="% Ach" />
                      ) : (
                        'No YTD'
                      )}
                    </span>
                  </div>

                  <AnimatedAchievementBar
                    percentage={kpi.achievementPct}
                    status={kpi.status}
                    updateKey={`${kpi.actualRaw}|${kpi.status}`}
                    ariaLabel={`${kpi.code} achievement progress`}
                  />

                  <p className="text-[11px] text-slate-500 truncate">
                    Target: {kpi.target} · {kpi.owner}
                  </p>
                </div>

                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0E4D6B]">
                    <BarChart3 className="w-3 h-3" />
                    Breakdown
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenUpdateStatus(kpi.code);
                      }}
                      className="inline-flex items-center gap-1 font-semibold text-slate-700 hover:text-[#C81E24] cursor-pointer whitespace-nowrap"
                    >
                      <Pencil className="w-3 h-3" />
                      {isPending ? 'Enter YTD' : 'Edit'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Primary Charts Split: Corporate KPI Achievement + Multi-Month Trajectory */}
      <section className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Corporate KPI Achievement (K1–K10)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Click any KPI bar to inspect historical data points &amp; Q1–Q4 2027 quarterly forecasts
              </p>
            </div>
            {canOpen('kpis') && (
              <button
                type="button"
                onClick={() => onNavigate('kpis')}
                className="text-xs font-medium text-[#0E4D6B] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Full 20-KPI Ledger →
              </button>
            )}
          </div>
          <div className="flex-1 min-h-[320px]">
            <CorporateKpiChart kpis={kpis} onSelectKpi={onOpenKpiBreakdown} height={330} />
          </div>
        </div>

        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="flex items-start justify-between gap-4 mb-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Verified YTD 2026 KPI Trajectory
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Populates automatically from verified YTD 2026 KPI entries &amp; historical points
              </p>
            </div>
            <span className="font-mono text-xs text-slate-500 whitespace-nowrap shrink-0">
              Target: 100%
            </span>
          </div>
          <div className="flex-1 min-h-[320px]">
            <TrajectoryChart data={trajectory} height={290} />
          </div>
        </div>
      </section>

      {/* Monthly Procurement & Operational Spend Trends */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-slate-200 mb-4">
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">
              Monthly Procurement &amp; Operational Spend Trends (USD)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tracks monthly foreign/local procurement disbursements, logistics &amp; warehouse operating costs, and budget cap variance
            </p>
          </div>
          {!readOnly && onManageSpend && (
            <button
              type="button"
              onClick={onManageSpend}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0B3C53] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              Manage Spend Ledger
            </button>
          )}
        </div>
        <MonthlySpendTrendsChart
          data={monthlySpend}
          orders={orders}
          height={290}
          readOnly={readOnly}
          onManageSpend={onManageSpend}
        />

        {/* Dedicated Monthly Variance Breakdown Table */}
        <div className="mt-5 pt-4 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="font-display text-sm font-bold text-slate-900">
                Monthly Spend vs. Budget Variance Breakdown (YTD 2026)
              </h3>
              <p className="text-[11px] text-slate-500">
                Month-by-month comparison of actual procurement &amp; operational disbursements against monthly budget cap (positive variance = under budget).
              </p>
            </div>
            <span className="font-mono text-xs text-slate-600">
              YTD Utilization:{' '}
              <strong className={spendSummary.budgetUtilizationPct > 100 ? 'text-[#B91C1C]' : 'text-[#15803D]'}>
                {spendSummary.budgetUtilizationPct.toFixed(1)}%
              </strong>
            </span>
          </div>

          {spendSummary.rows.length === 0 ? (
            <div className="border border-slate-200 rounded-md py-6 px-4 text-center text-xs text-slate-500 bg-slate-50/50">
              No monthly spend entries logged yet — click Manage Spend Ledger to add monthly procurement and operational spend records.
            </div>
          ) : (
            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5 text-left font-semibold whitespace-nowrap">Month</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Procurement ($)</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Operational ($)</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Total Actual ($)</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Budget Cap ($)</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Variance ($)</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Variance %</th>
                    <th className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">Utilization %</th>
                    <th className="px-3 py-2.5 text-left font-semibold min-w-[140px]">Source Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {spendSummary.rows.map((row) => {
                    const utilizationPct =
                      row.budgetCapUsd > 0
                        ? (row.totalSpendUsd / row.budgetCapUsd) * 100
                        : 0;
                    const variancePct =
                      row.budgetCapUsd > 0
                        ? (row.varianceUsd / row.budgetCapUsd) * 100
                        : 0;
                    const isOverBudget = row.varianceUsd < 0;
                    return (
                      <tr key={row.month} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">
                          {row.month}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          ${row.procurementSpendUsd.toLocaleString('en-US')}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                          ${row.operationalSpendUsd.toLocaleString('en-US')}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                          ${row.totalSpendUsd.toLocaleString('en-US')}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                          ${row.budgetCapUsd.toLocaleString('en-US')}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                            isOverBudget ? 'text-[#B91C1C]' : 'text-[#15803D]'
                          }`}
                        >
                          {row.varianceUsd >= 0 ? '+' : '-'}$
                          {Math.abs(row.varianceUsd).toLocaleString('en-US')}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                            isOverBudget ? 'text-[#B91C1C]' : 'text-[#15803D]'
                          }`}
                        >
                          {variancePct >= 0 ? '+' : ''}
                          {variancePct.toFixed(1)}%
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {utilizationPct.toFixed(1)}%
                        </td>
                        <td className="px-3 py-2 text-slate-500">
                          {row.sourceRef || '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-slate-50 border-t-2 border-slate-200 font-semibold text-slate-900">
                  {(() => {
                    const ytdVar = spendSummary.totalBudgetCapUsd - spendSummary.totalCombinedUsd;
                    const ytdVarPct =
                      spendSummary.totalBudgetCapUsd > 0
                        ? (ytdVar / spendSummary.totalBudgetCapUsd) * 100
                        : 0;
                    const isOver = ytdVar < 0;
                    return (
                      <tr>
                        <td className="px-3 py-2.5 whitespace-nowrap">YTD Total ({spendSummary.rows.length} mo)</td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          ${spendSummary.totalProcurementUsd.toLocaleString('en-US')}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          ${spendSummary.totalOperationalUsd.toLocaleString('en-US')}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          ${spendSummary.totalCombinedUsd.toLocaleString('en-US')}
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          ${spendSummary.totalBudgetCapUsd.toLocaleString('en-US')}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                            isOver ? 'text-[#B91C1C]' : 'text-[#15803D]'
                          }`}
                        >
                          {ytdVar >= 0 ? '+' : '-'}${Math.abs(ytdVar).toLocaleString('en-US')}
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap ${
                            isOver ? 'text-[#B91C1C]' : 'text-[#15803D]'
                          }`}
                        >
                          {ytdVarPct >= 0 ? '+' : ''}
                          {ytdVarPct.toFixed(1)}%
                        </td>
                        <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                          {spendSummary.budgetUtilizationPct.toFixed(1)}%
                        </td>
                        <td className="px-3 py-2.5 text-slate-500 font-normal">
                          Active Pipeline: ${spendSummary.activePipelineCommittedUsd.toLocaleString('en-US')}
                        </td>
                      </tr>
                    );
                  })()}
                </tfoot>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Critical KPI Alert Escalations */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-base font-bold text-[#991B1B]">
              Critical KPI Escalations · {summary.criticalCorporateKpis.length} Corporate KPIs At Risk
            </h2>
            <p className="text-xs text-slate-600 mt-0.5">
              Indicators below SLA thresholds once verifiable YTD 2026 data is logged
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('smt')}
            className="text-xs font-medium text-[#C81E24] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open SMT Sign-Off &amp; Action Plan →
          </button>
        </div>

        {summary.criticalCorporateKpis.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-600 space-y-2">
            <p className="font-semibold text-slate-800">
              {scoredCorporateCount === 0
                ? 'No sample escalations loaded — enter verified YTD 2026 KPIs to evaluate SLA thresholds.'
                : 'No Corporate KPIs (K1–K10) are currently flagged At Risk.'}
            </p>
            {!readOnly && scoredCorporateCount === 0 && (
              <button
                type="button"
                onClick={() => onOpenUpdateStatus('K1')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                Enter Verified YTD 2026 Data
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 mt-4">
            {summary.criticalCorporateKpis.map((kpi) => (
              <div
                key={kpi.code}
                className="border border-red-200/80 bg-red-50/30 rounded-md p-4 flex flex-col justify-between gap-3"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono font-semibold text-[#991B1B]">
                      {kpi.code} · {kpi.department}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[#991B1B]">
                      {kpi.achievementPct ?? 0}% Ach
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenKpiBreakdown(kpi.code)}
                    className="font-display font-semibold text-sm text-slate-900 hover:text-[#0E4D6B] hover:underline mt-1.5 text-left cursor-pointer"
                  >
                    {kpi.name}
                  </button>
                  <p className="text-xs text-slate-600 mt-1 font-mono tabular-nums">
                    Actual: <strong className="text-slate-900">{kpi.actualRaw}</strong> vs Target:{' '}
                    {kpi.target}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Owner: {kpi.owner}
                    {kpi.verifiedSourceRef ? ` · Source: ${kpi.verifiedSourceRef}` : ''}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-red-200/60">
                  {readOnly ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
                      <CheckCircle2
                        className={`w-3.5 h-3.5 ${
                          kpi.approval === 'Verified & Approved' ? 'text-[#16A34A]' : 'text-slate-400'
                        }`}
                      />
                      <span>{kpi.approval}</span>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToggleApproval(kpi.code)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      <CheckCircle2
                        className={`w-3.5 h-3.5 ${
                          kpi.approval === 'Verified & Approved' ? 'text-[#16A34A]' : 'text-slate-400'
                        }`}
                      />
                      <span>{kpi.approval}</span>
                    </button>
                  )}
                  <div className="flex items-center gap-2.5">
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => onOpenUpdateStatus(kpi.code)}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 hover:text-slate-900 whitespace-nowrap cursor-pointer"
                      >
                        <Pencil className="w-3 h-3 text-[#0E4D6B]" />
                        Update Status
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenKpiBreakdown(kpi.code)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#0E4D6B] hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Breakdown
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 4 Departmental Operational Scorecards */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Inventory & Fulfillment */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="bg-[#C81E24] text-white px-5 py-3.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold">Inventory &amp; Fulfillment</h3>
              <p className="text-xs text-red-100">
                Owner: Assefa Hagose · 9 Hubs (incl. Dessie) · K1, K2, K3, K11, K12
              </p>
            </div>
            {canOpen('inventory') && (
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-white/90 hover:text-white underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                Track Stock →
              </button>
            )}
          </div>
          <div className="p-5 grid grid-cols-2 gap-4 text-xs">
            <div className="border-b border-slate-100 pb-3">
              <p className="text-slate-500">Regional Stockout Rate · High Risk</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-[#B91C1C] mt-0.5">
                {skus.length > 0
                  ? `${stockoutMetrics.regionalStockoutRatePct.toFixed(1)}% · ${highRiskSkus.length} SKUs`
                  : 'Awaiting Data'}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-x-2 gap-y-1">
                {skus.length === 0 ? (
                  <span className="text-slate-500">Import or add weekly stock in Inventory</span>
                ) : (
                  skus.slice(0, 4).map((sku) => {
                    const st = getSkuStockoutStats(sku);
                    return (
                      <button
                        key={sku.id}
                        type="button"
                        onClick={() => onSelectSku(sku.id)}
                        className="text-[#0E4D6B] font-medium hover:underline cursor-pointer text-left"
                      >
                        {sku.shortName} ({st.stockoutRatePct.toFixed(0)}%)
                      </button>
                    );
                  })
                )}
              </div>
            </div>
            <div className="border-b border-slate-100 pb-3">
              <p className="text-slate-500">Expiry Alerts · Wastage (K12)</p>
              <p className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-0.5">
                {totalExpiryAlerts}
              </p>
              <p className="text-slate-600 mt-1">
                K12 Wastage:{' '}
                <button
                  type="button"
                  onClick={() => onOpenKpiBreakdown('K12')}
                  className="font-semibold text-[#0E4D6B] hover:underline cursor-pointer"
                >
                  {formatMetricValue('K12')}
                </button>{' '}
                (Target &lt;2%)
              </p>
            </div>
            <div>
              <p className="text-slate-500">Forecast Accuracy (K2) · OTD (K3)</p>
              <p className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                <button
                  type="button"
                  onClick={() => onOpenKpiBreakdown('K2')}
                  className="hover:text-[#0E4D6B] hover:underline cursor-pointer"
                >
                  {formatMetricValue('K2')}
                </button>{' '}
                ·{' '}
                <button
                  type="button"
                  onClick={() => onOpenKpiBreakdown('K3')}
                  className="hover:text-[#0E4D6B] hover:underline cursor-pointer"
                >
                  {formatMetricValue('K3')}
                </button>
              </p>
              <p className="text-slate-500 mt-0.5">
                Targets: ≥75% · ≥95% · <StatusText status={kpiMap.K2?.status ?? 'Pending'} />
              </p>
            </div>
            <div>
              <p className="text-slate-500">Inventory Accuracy (K11) · Active Orders</p>
              <p className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                <button
                  type="button"
                  onClick={() => onOpenKpiBreakdown('K11')}
                  className="hover:text-[#0E4D6B] hover:underline cursor-pointer"
                >
                  {formatMetricValue('K11')}
                </button>{' '}
                · {activeOrdersCount} Active
              </p>
              <p className="text-slate-500 mt-0.5">
                A-Item Stock-out (K1):{' '}
                <button
                  type="button"
                  onClick={() => onOpenKpiBreakdown('K1')}
                  className="font-semibold text-[#0E4D6B] hover:underline cursor-pointer"
                >
                  {formatMetricValue('K1')}
                </button>{' '}
                (Target: {kpiMap.K1?.target ?? '0 Days'})
              </p>
            </div>
          </div>
        </div>

        {/* 2. Procurement */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="bg-[#C81E24] text-white px-5 py-3.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold">Procurement &amp; Port Logistics</h3>
              <p className="text-xs text-red-100">
                Owner: Bemnet Abebe · Connected: K4, K5, K13, K14, K15
              </p>
            </div>
            {canOpen('inventory') && (
              <button
                type="button"
                onClick={() => onNavigate('inventory')}
                className="text-xs font-medium text-white/90 hover:text-white underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                {orders.length} Orders →
              </button>
            )}
          </div>
          <div className="p-5 space-y-4 text-xs">
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-medium text-slate-700">Pipeline Progress at Port / DKT Central WH</span>
                <span className="font-mono tabular-nums font-semibold text-[#0E4D6B]">
                  {orders.length > 0 ? (
                    <>
                      <AnimatedMetricValue value={portPct} suffix="%" /> ({atPortOrCentralWh} of {orders.length} orders)
                    </>
                  ) : (
                    'No shipments logged'
                  )}
                </span>
              </div>
              <AnimatedAchievementBar
                percentage={orders.length > 0 ? portPct : 0}
                colorHex="#0E4D6B"
                heightClass="h-2.5"
                updateKey={`${atPortOrCentralWh}|${orders.length}`}
                ariaLabel="Pipeline progress at Port and DKT Central Warehouse"
              />
            </div>
            <div className="grid grid-cols-2 gap-4 pt-1">
              <div>
                <p className="text-slate-500">Foreign Lead Time (K4)</p>
                <button
                  type="button"
                  onClick={() => onOpenKpiBreakdown('K4')}
                  className="font-mono tabular-nums text-lg font-bold text-slate-900 hover:text-[#0E4D6B] hover:underline mt-0.5 cursor-pointer"
                >
                  {formatMetricValue('K4')}
                </button>
                <p className="text-slate-500">
                  Target: ≤90 Days · Local (K13): {formatMetricValue('K13')}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Logistics Cost Ratio (K5)</p>
                <button
                  type="button"
                  onClick={() => onOpenKpiBreakdown('K5')}
                  className="font-mono tabular-nums text-lg font-bold text-slate-900 hover:text-[#0E4D6B] hover:underline mt-0.5 cursor-pointer"
                >
                  {formatMetricValue('K5')}
                </button>
                <p className="text-slate-500">
                  Target: ≤5% · Req Match (K15): {formatMetricValue('K15')}
                </p>
              </div>
            </div>
            <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-slate-600">
              {nextArrivalOrder ? (
                <>
                  <span>
                    Next Arrival: <strong className="text-slate-900">{nextArrivalOrder.skuName}</strong> ({nextArrivalOrder.currentStatus})
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelectSku(nextArrivalOrder.skuId)}
                    className="font-semibold text-[#0E4D6B] hover:underline cursor-pointer"
                  >
                    Inspect {nextArrivalOrder.orderCode} →
                  </button>
                </>
              ) : (
                <span>No active consignments logged — import weekly procurement pipeline in Inventory.</span>
              )}
            </div>
          </div>
        </div>

        {/* 3. Regulatory Affairs */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="bg-[#C81E24] text-white px-5 py-3.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold">Regulatory Affairs</h3>
              <p className="text-xs text-red-100">
                Owner: Mintesinote Nida · Connected: K6, K7, K8, K16, K17
              </p>
            </div>
            <span className="font-mono text-xs text-red-100 font-semibold">
              {regulatoryAtRiskCount > 0 ? `${regulatoryAtRiskCount} At Risk` : 'YTD 2026'}
            </span>
          </div>
          <div className="p-5 grid grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-slate-500">Valid Product Registrations (K6)</p>
              <button
                type="button"
                onClick={() => onOpenKpiBreakdown('K6')}
                className="font-mono tabular-nums text-2xl font-bold text-slate-900 hover:text-[#0E4D6B] hover:underline mt-0.5 cursor-pointer"
              >
                {formatMetricValue('K6')}
              </button>
              <p className="text-slate-500 mt-1">Target: 100% · EFDA dossiers</p>
            </div>
            <div>
              <p className="text-slate-500">GDP / CAPA / SOP (K7)</p>
              <button
                type="button"
                onClick={() => onOpenKpiBreakdown('K7')}
                className="font-mono tabular-nums text-2xl font-bold text-slate-900 hover:text-[#0E4D6B] hover:underline mt-0.5 cursor-pointer"
              >
                {formatMetricValue('K7')}
              </button>
              <p className="text-slate-500 mt-1">Target: ≥95% / ≥90% / 100%</p>
            </div>
            <div className="col-span-2 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <span className="text-slate-600">
                Marketing Clearance (K8):{' '}
                <button
                  type="button"
                  onClick={() => onOpenKpiBreakdown('K8')}
                  className="font-mono font-bold text-slate-900 hover:text-[#0E4D6B] hover:underline cursor-pointer"
                >
                  {formatMetricValue('K8')}
                </button>{' '}
                (Target ≤30 Days)
              </span>
              {canOpen('calculator') && (
                <button
                  type="button"
                  onClick={() => onOpenKpiCalculator('K8')}
                  className="font-semibold text-[#0E4D6B] hover:underline cursor-pointer"
                >
                  Simulate K8 SLA →
                </button>
              )}
            </div>
          </div>
        </div>

        {/* 4. MIS / IT */}
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="bg-[#C81E24] text-white px-5 py-3.5 flex items-center justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold">MIS / IT Systems</h3>
              <p className="text-xs text-red-100">
                Owner: Ahmed Seid · Connected: K9, K10, K18, K19, K20
              </p>
            </div>
            <span className="font-mono text-xs text-red-100 font-semibold">SAP B1 &amp; POS</span>
          </div>
          <div className="p-5 grid grid-cols-2 gap-4 text-xs">
            <div>
              <p className="text-slate-500">SAP Uptime (K9)</p>
              <button
                type="button"
                onClick={() => onOpenKpiBreakdown('K9')}
                className="font-mono tabular-nums text-2xl font-bold text-slate-900 hover:text-[#0E4D6B] hover:underline mt-0.5 cursor-pointer"
              >
                {formatMetricValue('K9')}
              </button>
              <p className="text-slate-500 mt-1">
                Target: ≥99% ·{' '}
                {kpiMap.K9?.achievementPct !== null && kpiMap.K9?.achievementPct !== undefined
                  ? `${kpiMap.K9.achievementPct}% Ach`
                  : 'Pending YTD'}
              </p>
            </div>
            <div>
              <p className="text-slate-500">POS-SAP Synchronization (K10)</p>
              <button
                type="button"
                onClick={() => onOpenKpiBreakdown('K10')}
                className="font-mono tabular-nums text-2xl font-bold text-slate-900 hover:text-[#0E4D6B] hover:underline mt-0.5 cursor-pointer"
              >
                {formatMetricValue('K10')}
              </button>
              <p className="text-slate-500 mt-1">
                Target: ≥95% ·{' '}
                {kpiMap.K10?.achievementPct !== null && kpiMap.K10?.achievementPct !== undefined
                  ? `${kpiMap.K10.achievementPct}% Ach`
                  : 'Pending YTD'}
              </p>
            </div>
            <div className="col-span-2 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-slate-600">
              <span>
                IT Resolution (K19):{' '}
                <strong className="font-mono text-slate-900">{formatMetricValue('K19')}</strong> · Txn Acc (K18):{' '}
                <strong className="font-mono text-slate-900">{formatMetricValue('K18')}</strong> · Access (K20):{' '}
                <strong className="font-mono text-slate-900">{formatMetricValue('K20')}</strong>
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
