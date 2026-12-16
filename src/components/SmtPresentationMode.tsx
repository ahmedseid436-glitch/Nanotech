import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Printer, X } from 'lucide-react';
import type {
  DemandMonthPoint,
  KpiRecord,
  MonthlyTrajectoryPoint,
  PipelineMilestone,
  ProcurementOrder,
  RoutineTaskRecord,
  SmtReviewRecord,
  StockSku,
} from '../types/dashboard';
import {
  CRITICAL_MOS_THRESHOLD,
  SHIPMENT_STAGES,
  computeDepartmentComposites,
  computeExecutiveSummary,
} from '../utils/analytics';
import { CorporateKpiChart } from './charts/CorporateKpiChart';
import { StockMosChart } from './charts/StockMosChart';
import { TrajectoryChart } from './charts/TrajectoryChart';
import { DemandCalendarChart } from './charts/DemandCalendarChart';
import { StatusText } from './StatusText';
import { SmtReferenceScorecardSlide } from './SmtReferenceScorecardSlide';
import { SmtDashboardCardsSlide } from './SmtDashboardCardsSlide';
import { downloadSmtPresentationPpt } from '../utils/exportSmtPpt';

interface SmtPresentationModeProps {
  open: boolean;
  onClose: () => void;
  kpis: KpiRecord[];
  userUpdatedCodes?: string[];
  skus: StockSku[];
  orders: ProcurementOrder[];
  trajectory: MonthlyTrajectoryPoint[];
  demandSeries: DemandMonthPoint[];
  milestones: PipelineMilestone[];
  tasks: RoutineTaskRecord[];
  reviews: SmtReviewRecord[];
  onSelectSku: (skuId: string) => void;
}

const SLIDE_TITLES = [
  '01. Operations KPI Dashboard (Target vs Achievement Cards)',
  '02. Operations KPIs: Target vs Achievement (SMT Scorecard)',
  '03. Corporate KPI Achievement Chart (K1–K10)',
  '04. Real-Time National Stock Risk & Pipeline Lift (9 Hubs)',
  '05. End-to-End Procurement & Port Pipeline',
  '06. Verified YTD 2026 Trajectory & Demand Calendar',
  '07. Departmental Composite Evaluation',
  '08. SMT Escalations, Decisions & Sign-Off',
];

export function SmtPresentationMode({
  open,
  onClose,
  kpis,
  userUpdatedCodes,
  skus,
  orders,
  trajectory,
  demandSeries,
  milestones,
  tasks,
  reviews,
  onSelectSku,
}: SmtPresentationModeProps) {
  const [slideIndex, setSlideIndex] = useState(0);
  const [scorecardMode, setScorecardMode] = useState<'reference' | 'live'>('live');
  const [exportingPpt, setExportingPpt] = useState(false);

  const handleDownloadPpt = async () => {
    if (exportingPpt) return;
    setExportingPpt(true);
    try {
      await downloadSmtPresentationPpt({
        scorecardMode,
        kpis,
        userUpdatedCodes,
        skus,
        orders,
        trajectory,
        demandSeries,
        milestones,
        tasks,
        reviews,
      });
    } finally {
      setExportingPpt(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        setSlideIndex((prev) => Math.min(SLIDE_TITLES.length - 1, prev + 1));
      }
      if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        setSlideIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const summary = computeExecutiveSummary(kpis);
  const composite = computeDepartmentComposites(kpis, tasks);
  const highRiskSkus = skus.filter((s) => s.nationalMos < CRITICAL_MOS_THRESHOLD);
  const latestReview = reviews[0];

  return (
    <div
      className="fixed inset-0 z-50 bg-[#F8FAFC] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="DKT Ethiopia SMT Executive Presentation Mode"
    >
      {/* Presentation Top Chrome */}
      <header className="no-print bg-[#0F172A] text-white px-6 py-3 flex items-center justify-between gap-4 shrink-0">
        <div className="flex items-center gap-4 min-w-0">
          <span className="font-display font-bold text-sm tracking-tight text-white whitespace-nowrap shrink-0">
            DKT Ethiopia · SMT Executive Deck
          </span>
          <span className="text-xs text-slate-400 hidden md:inline truncate">
            {SLIDE_TITLES[slideIndex]}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {(slideIndex === 0 || slideIndex === 1) && (
            <div
              role="group"
              aria-label="SMT scorecard view mode"
              className="hidden sm:inline-flex items-center p-0.5 bg-slate-800 rounded-md"
            >
              <button
                type="button"
                onClick={() => setScorecardMode('live')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-sm whitespace-nowrap cursor-pointer ${
                  scorecardMode === 'live'
                    ? 'bg-white text-slate-900 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                YTD 2026 Live
              </button>
              <button
                type="button"
                onClick={() => setScorecardMode('reference')}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-sm whitespace-nowrap cursor-pointer ${
                  scorecardMode === 'reference'
                    ? 'bg-white text-slate-900 font-semibold'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                Nov 2026 Ref
              </button>
            </div>
          )}
          <span className="font-mono text-xs text-slate-300 tabular-nums whitespace-nowrap">
            Slide {slideIndex + 1} / {SLIDE_TITLES.length}
          </span>
          <button
            type="button"
            onClick={handleDownloadPpt}
            disabled={exportingPpt}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] disabled:opacity-60 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingPpt ? 'Generating PPT...' : 'Download PPT'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-md whitespace-nowrap cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            Print / PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Exit SMT presentation mode"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md whitespace-nowrap cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            Exit Deck
          </button>
        </div>
      </header>

      {/* Main Slide Canvas */}
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        {slideIndex === 0 ? (
          <div className="max-w-[1320px] mx-auto">
            <SmtDashboardCardsSlide
              mode={scorecardMode}
              liveKpis={kpis}
              userUpdatedCodes={userUpdatedCodes}
            />
          </div>
        ) : slideIndex === 1 ? (
          <div className="max-w-[1320px] mx-auto">
            <SmtReferenceScorecardSlide
              mode={scorecardMode}
              liveKpis={kpis}
              userUpdatedCodes={userUpdatedCodes}
            />
          </div>
        ) : (
        <div className="max-w-6xl mx-auto bg-white border border-slate-200 rounded-lg p-6 lg:p-8 min-h-[580px] flex flex-col justify-between gap-6">
          {/* Slide 3: Executive Scorecard Chart */}
          {slideIndex === 2 && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b-2 border-[#C81E24] pb-4">
                <div>
                  <p className="text-xs font-mono text-[#C81E24] font-semibold">
                    DKT ETHIOPIA · OPERATIONS DEPARTMENT · JAN 2027 Q1 SMT REVIEW
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
                    Corporate KPI Executive Scorecard (K1–K10)
                  </h2>
                </div>
                <p className="font-mono text-xs text-slate-500">
                  Confidential · Senior Management Team
                </p>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="border border-slate-200 rounded-md p-4">
                  <p className="text-xs text-slate-500">Corporate Mean (K1–K10)</p>
                  <p className="font-mono tabular-nums text-3xl font-bold text-slate-900 mt-1">
                    {summary.corporateMeanPct.toFixed(1)}%
                  </p>
                </div>
                <div className="border border-slate-200 rounded-md p-4">
                  <p className="text-xs text-slate-500">On Track</p>
                  <p className="font-mono tabular-nums text-3xl font-bold text-[#15803D] mt-1">
                    {summary.corporateOnTrack} / 10
                  </p>
                </div>
                <div className="border border-slate-200 rounded-md p-4">
                  <p className="text-xs text-slate-500">Watch List</p>
                  <p className="font-mono tabular-nums text-3xl font-bold text-[#B45309] mt-1">
                    {summary.corporateWatch} / 10
                  </p>
                </div>
                <div className="border border-slate-200 rounded-md p-4">
                  <p className="text-xs text-slate-500">Critical At Risk</p>
                  <p className="font-mono tabular-nums text-3xl font-bold text-[#B91C1C] mt-1">
                    {summary.corporateAtRisk} / 10
                  </p>
                </div>
              </div>

              <CorporateKpiChart kpis={kpis} height={320} />
            </div>
          )}

          {/* Slide 4: Real-Time National Stock Risk */}
          {slideIndex === 3 && (
            <div className="space-y-6">
              <div className="border-b-2 border-[#0E4D6B] pb-4 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-mono text-[#0E4D6B] font-semibold">
                    SMT FIG. P1 · 9-HUB NATIONAL STOCK STATUS (INCL. DESSIE) &amp; INCOMING PIPELINE
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
                    National MOS vs. Post-Pipeline Coverage Across 9 Hubs
                  </h2>
                </div>
                <p className="font-mono text-xs text-[#B91C1C] font-semibold">
                  {highRiskSkus.length} SKUs &lt; 2.0 mo SOH · {skus.reduce((acc, s) => acc + s.expiryAlertsCount, 0)} Expiry Alerts
                </p>
              </div>

              <StockMosChart skus={skus} onSelectSku={onSelectSku} height={350} />

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs pt-2 border-t border-slate-200">
                <div>
                  <p className="font-semibold text-[#B91C1C]">Zero-Pipeline Risk Monitor</p>
                  <p className="text-slate-600 mt-0.5">
                    {highRiskSkus.filter((s) => s.pipelineUnits === 0).length > 0
                      ? `${highRiskSkus.filter((s) => s.pipelineUnits === 0).map((s) => s.shortName).join(', ')} below 2.0 mo with 0 incoming pipeline.`
                      : 'No high-risk SKUs with zero incoming pipeline currently logged.'}
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-[#0E4D6B]">9-Hub Regional Coverage</p>
                  <p className="text-slate-600 mt-0.5">
                    Tracks DKT Central Warehouse and 8 regional branches (Addis Ababa, Adama, Dire Dawa, Hawassa, Bahir Dar, Mekelle, Jimma, Dessie).
                  </p>
                </div>
                <div>
                  <p className="font-semibold text-slate-900">Expiry Governance (K12)</p>
                  <p className="text-slate-600 mt-0.5">
                    {skus.reduce((acc, s) => acc + s.expiryAlertsCount, 0)} active expiry alerts monitored under FEFO dispatch rules.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Slide 5: Procurement Pipeline */}
          {slideIndex === 4 && (
            <div className="space-y-5">
              <div className="border-b-2 border-[#0E4D6B] pb-4 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-mono text-[#0E4D6B] font-semibold">
                    END-TO-END PROCUREMENT &amp; PORT LOGISTICS · {orders.length} LOGGED ORDERS
                  </p>
                  <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
                    Active Procurement Consignments ({orders.length})
                  </h2>
                </div>
                <p className="font-mono text-xs text-slate-500">
                  K4 Foreign Lead Time: {kpis.find((k) => k.code === 'K4')?.actualRaw ?? 'Pending'} vs ≤90d Target
                </p>
              </div>

              {orders.length === 0 ? (
                <div className="border border-slate-200 rounded-md py-16 text-center text-xs text-slate-500">
                  No procurement consignments entered yet. Import or add shipments in Inventory &amp; Pipeline.
                </div>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="text-left font-semibold px-3 py-2.5">Order</th>
                        <th className="text-left font-semibold px-3 py-2.5">Product &amp; Quantity</th>
                        <th className="text-left font-semibold px-3 py-2.5">Current Stage</th>
                        <th className="text-left font-semibold px-3 py-2.5">EDD</th>
                        <th className="text-left font-semibold px-3 py-2.5">MOS / Buffer Impact</th>
                        <th className="text-left font-semibold px-3 py-2.5">Risk</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {orders.map((o) => (
                        <tr key={o.orderCode}>
                          <td className="px-3 py-2.5 font-mono font-bold text-slate-900">
                            {o.orderCode}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="font-semibold text-slate-900 block">{o.skuName}</span>
                            <span className="text-slate-500 font-mono text-[11px]">{o.quantityLabel}</span>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-slate-800">
                            {SHIPMENT_STAGES[o.stageIndex]} · {o.currentStatus}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-700 whitespace-nowrap">
                            {o.edd}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[#0E4D6B] font-semibold">
                            {o.mosImpactLabel}
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusText status={o.riskTag} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Slide 6: Multi-Month Trajectory & Demand Calendar */}
          {slideIndex === 5 && (
            <div className="space-y-6">
              <div className="border-b-2 border-[#0E4D6B] pb-4">
                <p className="text-xs font-mono text-[#0E4D6B] font-semibold">
                  SMT FIG. T1 &amp; FIG. P2 · PERFORMANCE TRAJECTORY &amp; DEMAND OUTLOOK
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
                  Verified YTD 2026 Trajectory &amp; Pipeline Arrival Milestones
                </h2>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 mb-2">
                    Corporate KPI Achievement Trend
                  </h3>
                  <TrajectoryChart data={trajectory} height={240} compact />
                </div>
                <div>
                  <h3 className="font-display text-sm font-bold text-slate-900 mb-2">
                    Monthly National Demand &amp; Pipeline Arrivals
                  </h3>
                  <DemandCalendarChart
                    demandSeries={demandSeries}
                    milestones={milestones.slice(0, 4)}
                    height={165}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Slide 7: Departmental Composite Performance */}
          {slideIndex === 6 && (
            <div className="space-y-6">
              <div className="border-b-2 border-[#0E4D6B] pb-4">
                <p className="text-xs font-mono text-[#0E4D6B] font-semibold">
                  ACCOUNTABILITY EVALUATION · 60% CORPORATE KPI + 40% ROUTINE TASK EXECUTION
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
                  Departmental Composite Performance ({composite.overallCompositePct.toFixed(1)}% Overall)
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {composite.rows.map((row) => (
                  <div key={row.department} className="border border-slate-200 rounded-md p-5 space-y-2">
                    <p className="font-mono text-xs font-bold text-[#0E4D6B]">{row.shortName}</p>
                    <p className="font-mono tabular-nums text-3xl font-bold text-slate-900">
                      {row.compositeScorePct.toFixed(1)}%
                    </p>
                    <p className="text-xs text-slate-600">Owner: {row.owner}</p>
                    <p className="text-xs font-mono text-slate-500 pt-2 border-t border-slate-100">
                      KPI Avg: {row.kpiAvgPct.toFixed(1)}% · Tasks: {row.tasksApproved}/{row.tasksTotal}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {row.onTrackCount} On Track · {row.watchCount} Watch · {row.atRiskCount} At Risk
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Slide 8: SMT Escalations & Sign-Off */}
          {slideIndex === 7 && (
            <div className="space-y-6">
              {!latestReview ? (
                <div className="py-16 text-center space-y-2 text-xs text-slate-500">
                  <p className="font-display text-base font-bold text-slate-900">
                    Awaiting SMT Executive Sign-Off Entry
                  </p>
                  <p>
                    Once YTD 2026 KPI actuals are validated, record executive decisions and sign-off minutes in the SMT Review section.
                  </p>
                </div>
              ) : (
                <>
                  <div className="border-b-2 border-[#C81E24] pb-4 flex flex-wrap items-end justify-between gap-4">
                    <div>
                      <p className="text-xs font-mono text-[#C81E24] font-semibold">
                        SMT DECISIONS, ESCALATIONS &amp; EXECUTIVE SIGN-OFF
                      </p>
                      <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
                        {latestReview.period} · Chair: {latestReview.chair}
                      </h2>
                    </div>
                    <StatusText status={latestReview.status} className="text-sm" />
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed">{latestReview.summary}</p>

                  <div className="bg-slate-50 border border-slate-200 rounded-md p-5 space-y-3">
                    <h3 className="font-display text-base font-bold text-slate-900">
                      Required SMT Decisions &amp; Immediate Follow-Up Actions
                    </h3>
                    <ol className="list-decimal list-inside space-y-2.5 text-sm text-slate-800">
                      {latestReview.decisions.map((dec, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {dec}
                        </li>
                      ))}
                    </ol>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 text-xs font-mono text-slate-600">
                    <div className="border-t border-slate-300 pt-2">
                      Prepared by: {latestReview.recordedBy}
                    </div>
                    <div className="border-t border-slate-300 pt-2">
                      Reviewed by: {latestReview.chair}
                    </div>
                    <div className="border-t border-slate-300 pt-2">
                      Date: {latestReview.recordedDate}
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Slide Footer Bar */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-between text-[11px] font-mono text-slate-400">
            <span>DKT Ethiopia · Senior Management Team Operations &amp; Stock Review (Jan 2027)</span>
            <span>Strictly for Internal Executive Review · K1–K20</span>
          </div>
        </div>
        )}
      </main>

      {/* Bottom Slide Navigation Controls */}
      <footer className="no-print bg-white border-t border-slate-200 px-6 py-3 flex items-center justify-between gap-4 shrink-0">
        <button
          type="button"
          onClick={() => setSlideIndex((prev) => Math.max(0, prev - 1))}
          disabled={slideIndex === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
        >
          <ChevronLeft className="w-4 h-4" />
          Previous Slide
        </button>

        <div className="hidden md:flex items-center gap-1.5">
          {SLIDE_TITLES.map((title, idx) => (
            <button
              key={title}
              type="button"
              onClick={() => setSlideIndex(idx)}
              aria-label={`Go to ${title}`}
              className={`px-2.5 py-1.5 text-xs font-mono rounded-sm transition-colors cursor-pointer ${
                idx === slideIndex
                  ? 'bg-[#0E4D6B] text-white font-semibold'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              0{idx + 1}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setSlideIndex((prev) => Math.min(SLIDE_TITLES.length - 1, prev + 1))}
          disabled={slideIndex === SLIDE_TITLES.length - 1}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
        >
          Next Slide
          <ChevronRight className="w-4 h-4" />
        </button>
      </footer>
    </div>
  );
}
