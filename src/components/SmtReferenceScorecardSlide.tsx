import type { KpiRecord } from '../types/dashboard';
import {
  SMT_FUNCTION_ORDER,
  buildSmtScorecardSummary,
} from '../utils/smtScorecard';
import { KpiSparkline } from './KpiSparkline';

interface SmtReferenceScorecardSlideProps {
  mode: 'reference' | 'live';
  liveKpis: KpiRecord[];
  userUpdatedCodes?: string[];
}

export function SmtReferenceScorecardSlide({
  mode,
  liveKpis,
  userUpdatedCodes,
}: SmtReferenceScorecardSlideProps) {
  const summary = buildSmtScorecardSummary(mode, liveKpis, userUpdatedCodes);

  const groupedRows = SMT_FUNCTION_ORDER.map(({ key }) => ({
    functionGroup: key,
    items: summary.rows.filter((r) => r.functionGroup === key),
  }));

  return (
    <div className="bg-white border border-slate-200 rounded-md overflow-hidden shadow-xs flex flex-col">
      {/* Top Full-Width Crimson Banner */}
      <div className="bg-[#CC332B] px-7 py-4">
        <h2 className="font-display text-2xl sm:text-[28px] font-bold text-white tracking-tight leading-tight">
          Operations KPIs: Target vs Achievement
        </h2>
      </div>

      {/* Main White Slide Canvas */}
      <div className="px-7 pt-4 pb-5 space-y-3.5">
        <p className="text-[13px] sm:text-sm font-bold text-[#111827]">
          {mode === 'reference'
            ? 'Nov 2026 MTD / Q4 2026  |  20 KPIs across Logistics & Inventory, Procurement, Regulatory Affairs and MIS/IT'
            : 'YTD 2026 Live Verified  |  20 KPIs across Logistics & Inventory, Procurement, Regulatory Affairs and MIS/IT'}
        </p>

        {/* 2-Column Content Split: Left 20-KPI Grouped Table + Right Summary & Takeaways */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
          {/* Left 9 Columns: Grouped Scorecard Table */}
          <div className="xl:col-span-9 overflow-x-auto">
            <table className="w-full border-collapse text-[11.5px] leading-snug border border-[#DCDCDC]">
              <thead>
                <tr className="bg-[#9B1B15] text-white">
                  <th className="text-left font-bold px-2.5 py-2 border-r border-[#B23A34] w-[132px]">
                    Function
                  </th>
                  <th className="text-left font-bold px-2.5 py-2 border-r border-[#B23A34]">
                    KPI
                  </th>
                  <th className="text-center font-bold px-2 py-2 border-r border-[#B23A34] w-[42px]">
                    Freq.
                  </th>
                  <th className="text-center font-bold px-2.5 py-2 border-r border-[#B23A34] w-[124px]">
                    Target
                  </th>
                  <th className="text-center font-bold px-2.5 py-2 border-r border-[#B23A34] w-[104px]">
                    {mode === 'reference' ? 'Nov 2026 MTD' : 'YTD 2026 Live'}
                  </th>
                  <th className="text-center font-bold px-2 py-2 border-r border-[#B23A34] w-[106px]">
                    6-Mo Trend
                  </th>
                  <th className="text-center font-bold px-2.5 py-2 w-[90px]">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {groupedRows.map((group) =>
                  group.items.map((row, idx) => {
                    const rowBg = idx % 2 === 1 ? 'bg-[#F8F8F8]' : 'bg-white';
                    return (
                      <tr
                        key={row.code}
                        className={`${rowBg} border-t border-[#E2E2E2]`}
                      >
                        {idx === 0 && (
                          <td
                            rowSpan={group.items.length}
                            className="bg-[#FBECEB] text-[#9B1B15] font-bold px-2.5 py-2 align-middle border-r border-[#E2E2E2] text-[11px] tracking-tight"
                          >
                            {group.functionGroup}
                          </td>
                        )}
                        <td className="px-2.5 py-1.5 text-[#1F2937] border-r border-[#EAEAEA]">
                          {row.kpi}
                        </td>
                        <td className="px-2 py-1.5 text-center text-[#6B7280] border-r border-[#EAEAEA] font-mono">
                          {row.freq}
                        </td>
                        <td className="px-2.5 py-1.5 text-center text-[#1F2937] border-r border-[#EAEAEA] tabular-nums">
                          {row.target}
                        </td>
                        <td className="px-2.5 py-1.5 text-center font-bold text-[#111827] border-r border-[#EAEAEA] tabular-nums whitespace-nowrap">
                          {row.actual}
                        </td>
                        <td className="px-2 py-1.5 text-center border-r border-[#EAEAEA] whitespace-nowrap">
                          <KpiSparkline
                            series={row.trendSeries}
                            status={row.kpiStatus}
                            deltaPct={row.trendDeltaPct}
                            compact
                          />
                        </td>
                        <td className="px-2.5 py-1.5 text-center whitespace-nowrap font-semibold">
                          {row.status === 'Met' && (
                            <span className="text-[#2E7D32]">● Met</span>
                          )}
                          {row.status === 'Off target' && (
                            <span className="text-[#C62828]">● Off target</span>
                          )}
                          {row.status === 'No data' && (
                            <span className="text-[#616161]">○ No data</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* Right 3 Columns: 3 KPI Count Cards + Key Takeaways */}
          <div className="xl:col-span-3 space-y-3.5">
            {/* Top 3 Stat Boxes */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="bg-[#F5F5F5] border border-[#E5E5E5] rounded-md py-3.5 px-2 text-center">
                <p className="font-display text-3xl font-bold text-[#2E7D32] tabular-nums leading-none">
                  {summary.metCount}
                </p>
                <p className="text-[11px] font-medium text-[#4B5563] mt-1.5">Met</p>
              </div>
              <div className="bg-[#F5F5F5] border border-[#E5E5E5] rounded-md py-3.5 px-2 text-center">
                <p className="font-display text-3xl font-bold text-[#C62828] tabular-nums leading-none">
                  {summary.offTargetCount}
                </p>
                <p className="text-[11px] font-medium text-[#4B5563] mt-1.5">Off target</p>
              </div>
              <div className="bg-[#F5F5F5] border border-[#E5E5E5] rounded-md py-3.5 px-2 text-center">
                <p className="font-display text-3xl font-bold text-[#616161] tabular-nums leading-none">
                  {summary.noDataCount}
                </p>
                <p className="text-[11px] font-medium text-[#4B5563] mt-1.5">No data</p>
              </div>
            </div>

            {/* Key Takeaways Box */}
            <div className="bg-[#F3F3F3] border border-[#E2E2E2] rounded-md p-4 space-y-3 text-xs">
              <h3 className="font-display text-[15px] font-bold text-[#9B1B15]">
                Key takeaways
              </h3>

              {mode === 'live' ? (
                <>
                  <div className="space-y-1">
                    <p className="font-bold text-[#2E7D32]">On track ({summary.metCount})</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#1F2937] leading-snug">
                      {summary.rows.filter((r) => r.status === 'Met').length > 0 ? (
                        summary.rows
                          .filter((r) => r.status === 'Met')
                          .slice(0, 4)
                          .map((r) => (
                            <li key={r.code}>
                              {r.shortKpi}: {r.actual} (Target {r.target})
                            </li>
                          ))
                      ) : (
                        <li>Awaiting verified YTD 2026 KPI entries</li>
                      )}
                    </ul>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#C62828]">Off target ({summary.offTargetCount})</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#1F2937] leading-snug">
                      {summary.rows.filter((r) => r.status === 'Off target').length > 0 ? (
                        summary.rows
                          .filter((r) => r.status === 'Off target')
                          .slice(0, 4)
                          .map((r) => (
                            <li key={r.code}>
                              {r.shortKpi}: {r.actual} (Target {r.target})
                            </li>
                          ))
                      ) : (
                        <li>No indicators currently off target</li>
                      )}
                    </ul>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#555555]">Awaiting data ({summary.noDataCount})</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#1F2937] leading-snug">
                      <li>
                        {summary.noDataCount > 0
                          ? `${summary.noDataCount} indicators pending verified YTD 2026 submission within 48h.`
                          : 'All 20 KPI indicators reported with verifiable sources.'}
                      </li>
                    </ul>
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1">
                    <p className="font-bold text-[#2E7D32]">On track</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#1F2937] leading-snug">
                      <li>Zero A-item stock-outs; inventory accuracy 100%</li>
                      <li>Local lead time 27 days; request match 100%</li>
                      <li>IT incident resolution 1hr up to 2hrs (target ≤24h)</li>
                    </ul>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#C62828]">Biggest gaps</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#1F2937] leading-snug">
                      <li>
                        Regulatory: clearance 60 vs 30 days, GDP/CAPA/SOP 74%, CAPA not done
                      </li>
                      <li>Forecast accuracy 67%; on-time delivery 90%</li>
                      <li>
                        Foreign lead time 104 days (from &gt;120); logistics cost 5.5%
                      </li>
                      <li>
                        MIS/IT: SAP uptime 80%, POS-SAP sync &amp; accuracy 85%, access compliance 95%
                      </li>
                    </ul>
                  </div>

                  <div className="space-y-1">
                    <p className="font-bold text-[#555555]">Data to report</p>
                    <ul className="list-disc pl-4 space-y-1 text-[#1F2937] leading-snug">
                      <li>
                        Import permit acquisition timeliness has no Nov data (all 5 MIS/IT KPIs reported)
                      </li>
                    </ul>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Italic Source Footnote */}
        <p className="text-[11px] italic text-[#555555] pt-1">
          Source: Operation_KPIs.xlsx (2027 KPI Scorecard). Target = 2027 scorecard target, as no separate Q4 2026 target is in the file. Nov 2026 column is labelled &ldquo;Test&rdquo; in the source. Freq.: M = monthly, Q = quarterly. MIS/IT updated with latest reported actuals.
        </p>
      </div>

      {/* Bottom Full-Width Crimson Footer Banner */}
      <div className="bg-[#CC332B] px-7 py-2.5">
        <p className="font-display text-sm font-bold text-white tracking-tight">
          DKT Ethiopia&nbsp;&nbsp;|&nbsp;&nbsp;Operations KPI Scorecard
        </p>
      </div>
    </div>
  );
}
