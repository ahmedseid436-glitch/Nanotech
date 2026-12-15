import type { KpiRecord } from '../types/dashboard';
import {
  SMT_FUNCTION_ORDER,
  buildSmtScorecardSummary,
} from '../utils/smtScorecard';
import { AnimatedMetricValue } from './AnimatedAchievementBar';

interface SmtDashboardCardsSlideProps {
  mode: 'reference' | 'live';
  liveKpis: KpiRecord[];
  userUpdatedCodes?: string[];
}

export function SmtDashboardCardsSlide({
  mode,
  liveKpis,
  userUpdatedCodes,
}: SmtDashboardCardsSlideProps) {
  const summary = buildSmtScorecardSummary(mode, liveKpis, userUpdatedCodes);

  return (
    <div className="bg-white border border-slate-200 rounded-md overflow-hidden shadow-xs flex flex-col">
      {/* Top Full-Width Crimson Banner matching WhatsApp Reference */}
      <div className="bg-[#CC332B] px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-2xl sm:text-[26px] font-bold text-white tracking-tight leading-tight">
          Operations KPI Dashboard
        </h2>
        <p className="text-xs sm:text-sm font-medium text-white/95">
          {mode === 'reference'
            ? 'Nov 2026 MTD / Q4 2026  |  Target vs Achievement'
            : 'YTD 2026 Verified / 2027 Forecast  |  Target vs Achievement'}
        </p>
      </div>

      {/* Main White Slide Canvas */}
      <div className="px-6 pt-4 pb-3.5 space-y-4">
        {/* Top Row: 4 Metric Cards + Horizontal Function Breakdown Bar Chart */}
        <div className="grid grid-cols-2 lg:grid-cols-12 gap-3 items-stretch">
          {/* Card 1: Targets met */}
          <div className="lg:col-span-2 bg-[#F7F8F9] border border-[#E5E7EB] rounded-md px-3.5 py-3 text-center flex flex-col justify-center relative overflow-hidden">
            <div className="absolute top-0 left-3 right-3 h-1 bg-[#2E7D32] rounded-b-xs" />
            <p className="font-display text-3xl sm:text-[34px] font-bold text-[#2E7D32] tabular-nums leading-none mt-1">
              <AnimatedMetricValue value={summary.metCount} />
            </p>
            <p className="text-[11px] font-medium text-[#4B5563] mt-1.5">
              Targets met
            </p>
          </div>

          {/* Card 2: Off target */}
          <div className="lg:col-span-2 bg-[#F7F8F9] border border-[#E5E7EB] rounded-md px-3.5 py-3 text-center flex flex-col justify-center relative overflow-hidden">
            <div className="absolute top-0 left-3 right-3 h-1 bg-[#C62828] rounded-b-xs" />
            <p className="font-display text-3xl sm:text-[34px] font-bold text-[#C62828] tabular-nums leading-none mt-1">
              <AnimatedMetricValue value={summary.offTargetCount} />
            </p>
            <p className="text-[11px] font-medium text-[#4B5563] mt-1.5">
              Off target
            </p>
          </div>

          {/* Card 3: No data yet */}
          <div className="lg:col-span-2 bg-[#F7F8F9] border border-[#E5E7EB] rounded-md px-3.5 py-3 text-center flex flex-col justify-center relative overflow-hidden">
            <div className="absolute top-0 left-3 right-3 h-1 bg-[#6B7280] rounded-b-xs" />
            <p className="font-display text-3xl sm:text-[34px] font-bold text-[#616161] tabular-nums leading-none mt-1">
              <AnimatedMetricValue value={summary.noDataCount} />
            </p>
            <p className="text-[11px] font-medium text-[#4B5563] mt-1.5">
              No data yet
            </p>
          </div>

          {/* Card 4: Hit rate */}
          <div className="lg:col-span-2 bg-[#F7F8F9] border border-[#E5E7EB] rounded-md px-3.5 py-3 text-center flex flex-col justify-center relative overflow-hidden">
            <div className="absolute top-0 left-3 right-3 h-1 bg-[#B91C1C] rounded-b-xs" />
            <p className="font-display text-3xl sm:text-[34px] font-bold text-[#9B1B15] tabular-nums leading-none mt-1">
              <AnimatedMetricValue value={summary.hitRatePct} suffix="%" />
            </p>
            <p className="text-[11px] font-medium text-[#4B5563] mt-1.5">
              Hit rate (of {summary.reportedCount} reported)
            </p>
          </div>

          {/* Card 5: Horizontal Stacked Bar Chart by Function */}
          <div className="col-span-2 lg:col-span-4 bg-[#F7F8F9] border border-[#E5E7EB] rounded-md px-4 py-2.5 flex items-center gap-4">
            <div className="flex-1 space-y-1.5 min-w-0">
              {summary.byFunction.map((fn) => {
                const metPct = (fn.met / fn.total) * 100;
                const offPct = (fn.offTarget / fn.total) * 100;
                const noDataPct = (fn.noData / fn.total) * 100;
                return (
                  <div
                    key={fn.functionGroup}
                    className="grid grid-cols-[76px_1fr] items-center gap-2"
                  >
                    <span className="text-[11px] font-medium text-[#374151] text-right truncate">
                      {fn.shortLabel}
                    </span>
                    <div className="h-[18px] w-full flex overflow-hidden rounded-[2px] bg-[#E5E7EB]">
                      {fn.met > 0 && (
                        <div
                          style={{ width: `${metPct}%` }}
                          className="bg-[#2E7D32] text-white text-[10px] font-bold flex items-center justify-center tabular-nums"
                          title={`${fn.shortLabel}: ${fn.met} Met`}
                        >
                          {fn.met}
                        </div>
                      )}
                      {fn.offTarget > 0 && (
                        <div
                          style={{ width: `${offPct}%` }}
                          className="bg-[#C62828] text-white text-[10px] font-bold flex items-center justify-center tabular-nums"
                          title={`${fn.shortLabel}: ${fn.offTarget} Off target`}
                        >
                          {fn.offTarget}
                        </div>
                      )}
                      {fn.noData > 0 && (
                        <div
                          style={{ width: `${noDataPct}%` }}
                          className="bg-[#9CA3AF] text-white text-[10px] font-bold flex items-center justify-center tabular-nums"
                          title={`${fn.shortLabel}: ${fn.noData} No data`}
                        >
                          {fn.noData}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Vertical Legend */}
            <div className="shrink-0 space-y-1.5 text-[10px] font-medium text-[#374151] pr-0.5">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[1px] bg-[#2E7D32] inline-block" />
                <span>Met</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[1px] bg-[#C62828] inline-block" />
                <span>Off target</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-[1px] bg-[#9CA3AF] inline-block" />
                <span>No data</span>
              </div>
            </div>
          </div>
        </div>

        {/* 4-Column Functional Status Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {SMT_FUNCTION_ORDER.map(({ key }) => {
            const fnItems = summary.rows.filter((r) => r.functionGroup === key);
            const fnMet = fnItems.filter((r) => r.status === 'Met').length;

            return (
              <section
                key={key}
                aria-label={`${key} KPI status`}
                className="flex flex-col gap-2"
              >
                {/* Dark Crimson Function Header Bar */}
                <div className="bg-[#9B1B15] text-white px-3 py-1.5 rounded-[3px] flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-bold tracking-wide uppercase">
                    {key}
                  </h3>
                  <span className="text-[11px] font-semibold text-white/90 tabular-nums whitespace-nowrap">
                    {fnMet}/{fnItems.length} met
                  </span>
                </div>

                {/* 5 KPI Cards */}
                <div className="space-y-2">
                  {fnItems.map((row) => {
                    const isMet = row.status === 'Met';
                    const isOff = row.status === 'Off target';
                    const accentBg = isMet
                      ? 'bg-[#EAF5EB] border-l-[#2E7D32]'
                      : isOff
                      ? 'bg-[#FDF0F0] border-l-[#C62828]'
                      : 'bg-[#F3F4F6] border-l-[#757575]';
                    const valueColor = isMet
                      ? 'text-[#2E7D32]'
                      : isOff
                      ? 'text-[#C62828]'
                      : 'text-[#616161]';
                    const statusLabel = isMet
                      ? 'MET'
                      : isOff
                      ? 'OFF TARGET'
                      : 'NO DATA';
                    const isLongActual = row.actual.length > 9;

                    return (
                      <div
                        key={row.code}
                        className={`${accentBg} border-l-4 border-y border-r border-slate-200/80 rounded-r-[3px] px-3 py-2.5 flex items-center justify-between gap-2.5 min-h-[66px]`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-[12px] font-bold text-[#1F2937] leading-snug">
                            {row.shortKpi}
                          </p>
                          <p className="text-[10.5px] text-[#6B7280] mt-1 tabular-nums">
                            Target {row.target}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <p
                            className={`font-display font-bold tabular-nums leading-tight whitespace-nowrap ${valueColor} ${
                              isLongActual ? 'text-[14px]' : 'text-[19px]'
                            }`}
                          >
                            {row.actual}
                          </p>
                          <p
                            className={`text-[9.5px] font-bold tracking-wider uppercase mt-1 ${valueColor}`}
                          >
                            {statusLabel}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {/* Italic Source Footnote */}
        <p className="text-[10.5px] italic text-[#555555] pt-0.5">
          Source: Operation_KPIs.xlsx. Target = 2027 scorecard target (no separate Q4 2026 target in file); Nov 2026 values are marked &ldquo;Test&rdquo; in the source. MIS/IT status updated with latest reported figures.
        </p>
      </div>

      {/* Bottom Full-Width Crimson Footer Banner */}
      <div className="bg-[#CC332B] px-6 py-2">
        <p className="font-display text-xs sm:text-sm font-bold text-white tracking-tight">
          DKT Ethiopia&nbsp;&nbsp;|&nbsp;&nbsp;Operations 2027
        </p>
      </div>
    </div>
  );
}
