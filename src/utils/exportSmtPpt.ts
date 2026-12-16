import PptxGenJS from 'pptxgenjs';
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
} from './analytics';
import { SMT_FUNCTION_ORDER, buildSmtScorecardSummary } from './smtScorecard';

export interface SmtPptExportPayload {
  scorecardMode: 'reference' | 'live';
  kpis: KpiRecord[];
  userUpdatedCodes?: string[];
  skus: StockSku[];
  orders: ProcurementOrder[];
  trajectory: MonthlyTrajectoryPoint[];
  demandSeries: DemandMonthPoint[];
  milestones: PipelineMilestone[];
  tasks: RoutineTaskRecord[];
  reviews: SmtReviewRecord[];
}

const COLORS = {
  crimson: 'CC332B',
  darkCrimson: '9B1B15',
  slateBlue: '0E4D6B',
  ink: '111827',
  muted: '4B5563',
  lightBg: 'F7F8F9',
  border: 'D1D5DB',
  green: '2E7D32',
  greenBg: 'EAF5EB',
  red: 'C62828',
  redBg: 'FDF0F0',
  amber: 'B45309',
  grey: '616161',
  greyBg: 'F3F4F6',
  roseTint: 'FBECEB',
  white: 'FFFFFF',
};

function addCrimsonBanner(
  slide: PptxGenJS.Slide,
  title: string,
  rightSubtitle?: string,
  footerText = 'DKT Ethiopia  |  Operations 2027'
) {
  slide.background = { color: COLORS.white };
  slide.addShape('rect', {
    x: 0,
    y: 0,
    w: 13.333,
    h: 0.72,
    fill: { color: COLORS.crimson },
    line: { color: COLORS.crimson, width: 0 },
  });
  slide.addText(title, {
    x: 0.45,
    y: 0.14,
    w: rightSubtitle ? 7.8 : 12.4,
    h: 0.45,
    fontFace: 'Calibri',
    fontSize: 22,
    bold: true,
    color: COLORS.white,
    valign: 'middle',
  });
  if (rightSubtitle) {
    slide.addText(rightSubtitle, {
      x: 8.2,
      y: 0.16,
      w: 4.68,
      h: 0.4,
      fontFace: 'Calibri',
      fontSize: 11,
      color: COLORS.white,
      align: 'right',
      valign: 'middle',
    });
  }

  // Bottom crimson footer bar
  slide.addShape('rect', {
    x: 0,
    y: 7.08,
    w: 13.333,
    h: 0.42,
    fill: { color: COLORS.crimson },
    line: { color: COLORS.crimson, width: 0 },
  });
  slide.addText(footerText, {
    x: 0.45,
    y: 7.12,
    w: 12.4,
    h: 0.34,
    fontFace: 'Calibri',
    fontSize: 11,
    bold: true,
    color: COLORS.white,
    valign: 'middle',
  });
}

function addExecutiveHeader(
  slide: PptxGenJS.Slide,
  kicker: string,
  title: string,
  rightNote: string,
  accentColor: string
) {
  slide.background = { color: COLORS.white };
  slide.addText(kicker, {
    x: 0.45,
    y: 0.28,
    w: 9.0,
    h: 0.25,
    fontFace: 'Calibri',
    fontSize: 9.5,
    bold: true,
    color: accentColor,
  });
  slide.addText(title, {
    x: 0.45,
    y: 0.5,
    w: 9.4,
    h: 0.42,
    fontFace: 'Calibri',
    fontSize: 20,
    bold: true,
    color: COLORS.ink,
  });
  slide.addText(rightNote, {
    x: 9.6,
    y: 0.52,
    w: 3.28,
    h: 0.36,
    fontFace: 'Calibri',
    fontSize: 10,
    color: COLORS.muted,
    align: 'right',
    valign: 'middle',
  });
  slide.addShape('rect', {
    x: 0.45,
    y: 0.98,
    w: 12.43,
    h: 0.03,
    fill: { color: accentColor },
    line: { color: accentColor, width: 0 },
  });

  // Clean subtle executive footer
  slide.addShape('rect', {
    x: 0.45,
    y: 7.05,
    w: 12.43,
    h: 0.015,
    fill: { color: COLORS.border },
    line: { color: COLORS.border, width: 0 },
  });
  slide.addText('DKT Ethiopia · Senior Management Team Operations & Stock Review (Jan 2027)', {
    x: 0.45,
    y: 7.1,
    w: 8.5,
    h: 0.3,
    fontFace: 'Calibri',
    fontSize: 9,
    color: COLORS.muted,
  });
  slide.addText('Confidential · K1–K20 · DKT Central Warehouse', {
    x: 9.0,
    y: 7.1,
    w: 3.88,
    h: 0.3,
    fontFace: 'Calibri',
    fontSize: 9,
    color: COLORS.muted,
    align: 'right',
  });
}

/**
 * Builds the full 8-slide DKT Ethiopia SMT Executive PowerPoint presentation.
 */
export function buildSmtPresentationPpt(payload: SmtPptExportPayload): PptxGenJS {
  const {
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
  } = payload;

  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE';
  pptx.author = 'DKT Ethiopia Operations Department';
  pptx.company = 'DKT Ethiopia';
  pptx.title = 'DKT Ethiopia — Operations & Stock Status SMT Presentation (Jan 2027)';
  pptx.subject = 'Operations KPI Scorecard & National Stock Status';

  const scorecard = buildSmtScorecardSummary(scorecardMode, kpis, userUpdatedCodes);
  const execSummary = computeExecutiveSummary(kpis);
  const composite = computeDepartmentComposites(kpis, tasks);
  const latestReview = reviews[0];
  const highRiskSkus = skus.filter((s) => s.nationalMos < CRITICAL_MOS_THRESHOLD);

  // =========================================================================
  // SLIDE 1: Operations KPI Dashboard (4-Column Card Layout matching WhatsApp)
  // =========================================================================
  const s1 = pptx.addSlide();
  addCrimsonBanner(
    s1,
    'Operations KPI Dashboard',
    scorecardMode === 'reference'
      ? 'Nov 2026 MTD / Q4 2026  |  Target vs Achievement'
      : 'Jan 2027 Live / Q1 2027  |  Target vs Achievement',
    'DKT Ethiopia  |  Operations 2027'
  );

  // Top 4 KPI summary tiles
  const topTiles = [
    { val: String(scorecard.metCount), label: 'Targets met', color: COLORS.green },
    { val: String(scorecard.offTargetCount), label: 'Off target', color: COLORS.red },
    { val: String(scorecard.noDataCount), label: 'No data yet', color: COLORS.grey },
    {
      val: `${scorecard.hitRatePct}%`,
      label: `Hit rate (of ${scorecard.reportedCount} reported)`,
      color: COLORS.darkCrimson,
    },
  ];
  topTiles.forEach((tile, idx) => {
    const x = 0.45 + idx * 1.98;
    s1.addShape('roundRect', {
      x,
      y: 0.9,
      w: 1.85,
      h: 1.12,
      fill: { color: COLORS.lightBg },
      line: { color: COLORS.border, width: 0.75 },
    });
    s1.addShape('rect', {
      x: x + 0.14,
      y: 0.9,
      w: 1.57,
      h: 0.06,
      fill: { color: tile.color },
      line: { color: tile.color, width: 0 },
    });
    s1.addText(tile.val, {
      x,
      y: 1.05,
      w: 1.85,
      h: 0.55,
      fontFace: 'Calibri',
      fontSize: 28,
      bold: true,
      color: tile.color,
      align: 'center',
      valign: 'middle',
    });
    s1.addText(tile.label, {
      x: x + 0.05,
      y: 1.62,
      w: 1.75,
      h: 0.34,
      fontFace: 'Calibri',
      fontSize: 9.5,
      color: COLORS.muted,
      align: 'center',
      valign: 'middle',
    });
  });

  // Top-right horizontal function breakdown bar card
  const barBoxX = 8.42;
  s1.addShape('roundRect', {
    x: barBoxX,
    y: 0.9,
    w: 4.46,
    h: 1.12,
    fill: { color: COLORS.lightBg },
    line: { color: COLORS.border, width: 0.75 },
  });
  scorecard.byFunction.forEach((fn, idx) => {
    const rowY = 0.99 + idx * 0.24;
    s1.addText(fn.shortLabel, {
      x: barBoxX + 0.08,
      y: rowY,
      w: 0.96,
      h: 0.2,
      fontFace: 'Calibri',
      fontSize: 8.5,
      color: COLORS.ink,
      align: 'right',
      valign: 'middle',
    });
    const barTotalW = 2.4;
    let curX = barBoxX + 1.1;
    const segments = [
      { count: fn.met, color: COLORS.green },
      { count: fn.offTarget, color: COLORS.red },
      { count: fn.noData, color: '9CA3AF' },
    ];
    segments.forEach((seg) => {
      if (seg.count <= 0) return;
      const segW = (seg.count / fn.total) * barTotalW;
      s1.addShape('rect', {
        x: curX,
        y: rowY + 0.01,
        w: segW,
        h: 0.18,
        fill: { color: seg.color },
        line: { color: seg.color, width: 0 },
      });
      s1.addText(String(seg.count), {
        x: curX,
        y: rowY + 0.01,
        w: segW,
        h: 0.18,
        fontFace: 'Calibri',
        fontSize: 8,
        bold: true,
        color: COLORS.white,
        align: 'center',
        valign: 'middle',
      });
      curX += segW;
    });
  });
  // Bar legend
  const legendItems = [
    { label: 'Met', color: COLORS.green },
    { label: 'Off target', color: COLORS.red },
    { label: 'No data', color: '9CA3AF' },
  ];
  legendItems.forEach((item, idx) => {
    const ly = 1.08 + idx * 0.26;
    s1.addShape('rect', {
      x: barBoxX + 3.64,
      y: ly + 0.04,
      w: 0.11,
      h: 0.11,
      fill: { color: item.color },
      line: { color: item.color, width: 0 },
    });
    s1.addText(item.label, {
      x: barBoxX + 3.8,
      y: ly,
      w: 0.62,
      h: 0.2,
      fontFace: 'Calibri',
      fontSize: 8,
      color: COLORS.ink,
      valign: 'middle',
    });
  });

  // 4-Column Functional Status Grid
  SMT_FUNCTION_ORDER.forEach(({ key }, colIdx) => {
    const colX = 0.45 + colIdx * 3.14;
    const colW = 3.0;
    const fnItems = scorecard.rows.filter((r) => r.functionGroup === key);
    const fnMet = fnItems.filter((r) => r.status === 'Met').length;

    s1.addShape('rect', {
      x: colX,
      y: 2.18,
      w: colW,
      h: 0.34,
      fill: { color: COLORS.darkCrimson },
      line: { color: COLORS.darkCrimson, width: 0 },
    });
    s1.addText(key, {
      x: colX + 0.08,
      y: 2.18,
      w: 2.15,
      h: 0.34,
      fontFace: 'Calibri',
      fontSize: 9.5,
      bold: true,
      color: COLORS.white,
      valign: 'middle',
    });
    s1.addText(`${fnMet}/${fnItems.length} met`, {
      x: colX + 2.2,
      y: 2.18,
      w: 0.72,
      h: 0.34,
      fontFace: 'Calibri',
      fontSize: 9,
      bold: true,
      color: COLORS.white,
      align: 'right',
      valign: 'middle',
    });

    fnItems.forEach((row, rowIdx) => {
      const cardY = 2.6 + rowIdx * 0.82;
      const isMet = row.status === 'Met';
      const isOff = row.status === 'Off target';
      const fill = isMet ? COLORS.greenBg : isOff ? COLORS.redBg : COLORS.greyBg;
      const accent = isMet ? COLORS.green : isOff ? COLORS.red : COLORS.grey;
      const statusText = isMet ? 'MET' : isOff ? 'OFF TARGET' : 'NO DATA';

      s1.addShape('rect', {
        x: colX,
        y: cardY,
        w: colW,
        h: 0.73,
        fill: { color: fill },
        line: { color: COLORS.border, width: 0.5 },
      });
      s1.addShape('rect', {
        x: colX,
        y: cardY,
        w: 0.07,
        h: 0.73,
        fill: { color: accent },
        line: { color: accent, width: 0 },
      });

      s1.addText(row.shortKpi, {
        x: colX + 0.14,
        y: cardY + 0.06,
        w: 1.72,
        h: 0.34,
        fontFace: 'Calibri',
        fontSize: 9.5,
        bold: true,
        color: COLORS.ink,
        valign: 'top',
      });
      s1.addText(`Target ${row.target}`, {
        x: colX + 0.14,
        y: cardY + 0.44,
        w: 1.72,
        h: 0.22,
        fontFace: 'Calibri',
        fontSize: 8,
        color: COLORS.muted,
        valign: 'bottom',
      });

      s1.addText(row.actual, {
        x: colX + 1.82,
        y: cardY + 0.07,
        w: 1.1,
        h: 0.36,
        fontFace: 'Calibri',
        fontSize: row.actual.length > 9 ? 10.5 : 14,
        bold: true,
        color: accent,
        align: 'right',
        valign: 'middle',
      });
      s1.addText(statusText, {
        x: colX + 1.82,
        y: cardY + 0.44,
        w: 1.1,
        h: 0.22,
        fontFace: 'Calibri',
        fontSize: 7.5,
        bold: true,
        color: accent,
        align: 'right',
        valign: 'bottom',
      });
    });
  });

  s1.addText(
    'Source: Operation_KPIs.xlsx. Target = 2027 scorecard target; Nov 2026 values marked "Test" in source. MIS/IT status updated with latest reported actuals.',
    {
      x: 0.45,
      y: 6.72,
      w: 12.43,
      h: 0.28,
      fontFace: 'Calibri',
      fontSize: 8.5,
      italic: true,
      color: COLORS.muted,
    }
  );

  // =========================================================================
  // SLIDE 2: Operations KPIs: Target vs Achievement (Table Scorecard)
  // =========================================================================
  const s2 = pptx.addSlide();
  addCrimsonBanner(
    s2,
    'Operations KPIs: Target vs Achievement',
    undefined,
    'DKT Ethiopia  |  Operations KPI Scorecard'
  );
  s2.addText(
    scorecardMode === 'reference'
      ? 'Nov 2026 MTD / Q4 2026  |  20 KPIs across Logistics & Inventory, Procurement, Regulatory Affairs and MIS/IT'
      : 'Jan 2027 Live Sync / Q1 2027  |  20 KPIs across Logistics & Inventory, Procurement, Regulatory Affairs and MIS/IT',
    {
      x: 0.45,
      y: 0.82,
      w: 12.4,
      h: 0.28,
      fontFace: 'Calibri',
      fontSize: 11,
      bold: true,
      color: COLORS.ink,
    }
  );

  const tableRows: PptxGenJS.TableRow[] = [
    [
      { text: 'Function', options: { bold: true, color: COLORS.white, fill: { color: COLORS.darkCrimson } } },
      { text: 'KPI', options: { bold: true, color: COLORS.white, fill: { color: COLORS.darkCrimson } } },
      { text: 'Freq.', options: { bold: true, color: COLORS.white, fill: { color: COLORS.darkCrimson }, align: 'center' } },
      { text: 'Target', options: { bold: true, color: COLORS.white, fill: { color: COLORS.darkCrimson }, align: 'center' } },
      {
        text: scorecardMode === 'reference' ? 'Nov 2026 MTD' : 'Jan 2027 Live',
        options: { bold: true, color: COLORS.white, fill: { color: COLORS.darkCrimson }, align: 'center' },
      },
      { text: 'Status', options: { bold: true, color: COLORS.white, fill: { color: COLORS.darkCrimson }, align: 'center' } },
    ],
  ];

  SMT_FUNCTION_ORDER.forEach(({ key }) => {
    const groupItems = scorecard.rows.filter((r) => r.functionGroup === key);
    groupItems.forEach((row, idx) => {
      const bg = idx % 2 === 1 ? 'F8F8F8' : COLORS.white;
      const statusColor =
        row.status === 'Met' ? COLORS.green : row.status === 'Off target' ? COLORS.red : COLORS.grey;
      const statusPrefix = row.status === 'No data' ? '○ ' : '● ';
      const cells: PptxGenJS.TableCell[] = [];
      if (idx === 0) {
        cells.push({
          text: key,
          options: {
            rowspan: groupItems.length,
            bold: true,
            color: COLORS.darkCrimson,
            fill: { color: COLORS.roseTint },
            valign: 'middle',
            fontSize: 8.5,
          },
        });
      }
      cells.push(
        { text: row.kpi, options: { fill: { color: bg }, color: COLORS.ink } },
        { text: row.freq, options: { fill: { color: bg }, color: COLORS.muted, align: 'center' } },
        { text: row.target, options: { fill: { color: bg }, color: COLORS.ink, align: 'center' } },
        { text: row.actual, options: { fill: { color: bg }, color: COLORS.ink, bold: true, align: 'center' } },
        {
          text: `${statusPrefix}${row.status}`,
          options: { fill: { color: bg }, color: statusColor, bold: true, align: 'center' },
        }
      );
      tableRows.push(cells);
    });
  });

  s2.addTable(tableRows, {
    x: 0.45,
    y: 1.15,
    w: 9.25,
    colW: [1.55, 3.25, 0.52, 1.58, 1.25, 1.1],
    fontFace: 'Calibri',
    fontSize: 8.5,
    border: { pt: 0.5, color: 'DCDCDC' },
    rowH: 0.255,
    valign: 'middle',
  });

  // Right 3 summary boxes + Key takeaways
  const statBoxes = [
    { val: String(scorecard.metCount), label: 'Met', color: COLORS.green },
    { val: String(scorecard.offTargetCount), label: 'Off target', color: COLORS.red },
    { val: String(scorecard.noDataCount), label: 'No data', color: COLORS.grey },
  ];
  statBoxes.forEach((box, idx) => {
    const bx = 9.9 + idx * 1.02;
    s2.addShape('roundRect', {
      x: bx,
      y: 1.15,
      w: 0.94,
      h: 0.95,
      fill: { color: 'F5F5F5' },
      line: { color: COLORS.border, width: 0.6 },
    });
    s2.addText(box.val, {
      x: bx,
      y: 1.22,
      w: 0.94,
      h: 0.48,
      fontFace: 'Calibri',
      fontSize: 22,
      bold: true,
      color: box.color,
      align: 'center',
      valign: 'middle',
    });
    s2.addText(box.label, {
      x: bx,
      y: 1.72,
      w: 0.94,
      h: 0.3,
      fontFace: 'Calibri',
      fontSize: 8.5,
      color: COLORS.muted,
      align: 'center',
      valign: 'middle',
    });
  });

  s2.addShape('roundRect', {
    x: 9.9,
    y: 2.25,
    w: 2.98,
    h: 4.35,
    fill: { color: 'F3F3F3' },
    line: { color: COLORS.border, width: 0.6 },
  });
  s2.addText(
    [
      { text: 'Key takeaways\n\n', options: { bold: true, fontSize: 12, color: COLORS.darkCrimson } },
      { text: 'On track\n', options: { bold: true, fontSize: 9.5, color: COLORS.green } },
      {
        text: '• Zero A-item stock-outs; inventory accuracy 100%\n• Local lead time 27 days; request match 100%\n• IT incident resolution 1hr up to 2hrs (target ≤24h)\n\n',
        options: { fontSize: 8.5, color: COLORS.ink },
      },
      { text: 'Biggest gaps\n', options: { bold: true, fontSize: 9.5, color: COLORS.red } },
      {
        text: '• Regulatory: clearance 60 vs 30 days, GDP/CAPA/SOP 74%, CAPA not done\n• Forecast accuracy 67%; on-time delivery 90%\n• Foreign lead time 104 days; logistics cost 5.5%\n• MIS/IT: SAP uptime 80%, sync & accuracy 85%, access 95%\n\n',
        options: { fontSize: 8.5, color: COLORS.ink },
      },
      { text: 'Data to report\n', options: { bold: true, fontSize: 9.5, color: COLORS.grey } },
      {
        text: '• Import permit timeliness has no Nov data (all 5 MIS/IT KPIs reported)',
        options: { fontSize: 8.5, color: COLORS.ink },
      },
    ],
    {
      x: 10.05,
      y: 2.38,
      w: 2.68,
      h: 4.1,
      fontFace: 'Calibri',
      valign: 'top',
    }
  );

  // =========================================================================
  // SLIDE 3: Corporate KPI Executive Scorecard (K1–K10)
  // =========================================================================
  const s3 = pptx.addSlide();
  addExecutiveHeader(
    s3,
    'DKT ETHIOPIA · OPERATIONS DEPARTMENT · JAN 2027 Q1 SMT REVIEW',
    'Corporate KPI Achievement Scorecard (K1–K10)',
    'Confidential · Senior Management Team',
    COLORS.crimson
  );

  const corpMetrics = [
    { label: 'Corporate Mean (K1–K10)', val: `${execSummary.corporateMeanPct.toFixed(1)}%`, color: COLORS.ink },
    { label: 'On Track', val: `${execSummary.corporateOnTrack} / 10`, color: COLORS.green },
    { label: 'Watch List', val: `${execSummary.corporateWatch} / 10`, color: COLORS.amber },
    { label: 'Critical At Risk', val: `${execSummary.corporateAtRisk} / 10`, color: COLORS.red },
  ];
  corpMetrics.forEach((m, idx) => {
    const mx = 0.45 + idx * 3.14;
    s3.addShape('roundRect', {
      x: mx,
      y: 1.18,
      w: 3.0,
      h: 0.95,
      fill: { color: COLORS.lightBg },
      line: { color: COLORS.border, width: 0.75 },
    });
    s3.addText(m.label, {
      x: mx + 0.16,
      y: 1.26,
      w: 2.7,
      h: 0.26,
      fontFace: 'Calibri',
      fontSize: 9.5,
      color: COLORS.muted,
    });
    s3.addText(m.val, {
      x: mx + 0.16,
      y: 1.55,
      w: 2.7,
      h: 0.48,
      fontFace: 'Calibri',
      fontSize: 22,
      bold: true,
      color: m.color,
    });
  });

  const corpKpis = kpis.filter((k) => k.type === 'CORPORATE');
  s3.addChart(
    pptx.ChartType.bar,
    [
      {
        name: 'Achievement %',
        labels: corpKpis.map((k) => `${k.code} · ${k.name.slice(0, 26)}`),
        values: corpKpis.map((k) => k.achievementPct ?? 0),
      },
    ],
    {
      x: 0.45,
      y: 2.3,
      w: 12.43,
      h: 4.55,
      barDir: 'bar',
      showLegend: false,
      showValue: true,
      dataLabelFormatCode: '0"%"',
      valAxisMaxVal: 100,
      valAxisMinVal: 0,
      chartColors: [COLORS.slateBlue],
      catAxisLabelFontSize: 9,
      valAxisLabelFontSize: 9,
      dataLabelFontSize: 9,
    }
  );

  // =========================================================================
  // SLIDE 4: Real-Time National Stock Risk & Pipeline Lift
  // =========================================================================
  const s4 = pptx.addSlide();
  addExecutiveHeader(
    s4,
    'SMT FIG. P1 · NATIONAL STOCK STATUS (JACROS CENTRAL WH + 8 REGIONS INCL. DESSIE)',
    'Incoming Pipeline Lifts Near-Stockout A-Class SKUs',
    `${highRiskSkus.length} SKUs < 2.0 mo SOH · 21 Expiry Alerts`,
    COLORS.slateBlue
  );

  s4.addChart(
    pptx.ChartType.bar,
    [
      {
        name: 'National SOH (MOS)',
        labels: skus.map((s) => s.shortName),
        values: skus.map((s) => s.nationalMos),
      },
      {
        name: 'Incoming Pipeline (MOS)',
        labels: skus.map((s) => s.shortName),
        values: skus.map((s) => s.pipelineMos),
      },
    ],
    {
      x: 0.45,
      y: 1.15,
      w: 12.43,
      h: 4.45,
      barDir: 'col',
      barGrouping: 'stacked',
      showLegend: true,
      legendPos: 't',
      showValue: false,
      chartColors: [COLORS.crimson, COLORS.slateBlue],
      catAxisLabelFontSize: 8.5,
      valAxisLabelFontSize: 9,
      valAxisTitle: 'Months of Stock (MOS)',
      showValAxisTitle: true,
    }
  );

  const stockNotes = [
    {
      title: 'Zero-Pipeline Alert: IMPLANON NXT',
      body: 'Currently at 0.90 mo MOS with 0 incoming pipeline — immediate SMT requisition required.',
      color: COLORS.red,
    },
    {
      title: 'Port & DKT Central Warehouse Relief',
      body: 'CHOICE (+4.02m), Mela-One (+6.00m), and LEMLEM ORS (+10.35m) lift coverage into the 5–12m policy band upon release.',
      color: COLORS.slateBlue,
    },
    {
      title: 'Expiry Governance (K12: 0%)',
      body: '21 active alerts monitored (MVA flagged; SAFE-T-KIT Batch #SK-2409 FEFO split scheduled at DKT Central Warehouse).',
      color: COLORS.ink,
    },
  ];
  stockNotes.forEach((n, idx) => {
    const nx = 0.45 + idx * 4.18;
    s4.addShape('roundRect', {
      x: nx,
      y: 5.75,
      w: 4.02,
      h: 1.15,
      fill: { color: COLORS.lightBg },
      line: { color: COLORS.border, width: 0.6 },
    });
    s4.addText(
      [
        { text: `${n.title}\n`, options: { bold: true, fontSize: 10, color: n.color } },
        { text: n.body, options: { fontSize: 9, color: COLORS.muted } },
      ],
      { x: nx + 0.14, y: 5.84, w: 3.74, h: 0.98, fontFace: 'Calibri', valign: 'top' }
    );
  });

  // =========================================================================
  // SLIDE 5: End-to-End Procurement & Port Pipeline (8 Orders)
  // =========================================================================
  const s5 = pptx.addSlide();
  addExecutiveHeader(
    s5,
    'END-TO-END PROCUREMENT & PORT LOGISTICS · FY26 65% DELIVERED ($2.73M / $4.20M)',
    'Active Procurement Consignments (ORD-01 to ORD-08)',
    'K4 Foreign Lead Time: 104 Days vs ≤90d Target',
    COLORS.slateBlue
  );

  const orderRows: PptxGenJS.TableRow[] = [
    [
      { text: 'Order', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue } } },
      { text: 'Product & Quantity', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue } } },
      { text: 'Current Stage & Destination', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue } } },
      { text: 'EDD', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue }, align: 'center' } },
      { text: 'MOS / Buffer Impact', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue } } },
      { text: 'Risk', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue }, align: 'center' } },
    ],
    ...orders.map((o, idx): PptxGenJS.TableRow => {
      const bg = idx % 2 === 1 ? COLORS.lightBg : COLORS.white;
      const rColor =
        o.riskTag === 'HIGH RISK' ? COLORS.red : o.riskTag === 'WATCH' ? COLORS.amber : COLORS.green;
      return [
        { text: o.orderCode, options: { bold: true, fill: { color: bg }, color: COLORS.ink } },
        { text: `${o.skuName}\n${o.quantityLabel}`, options: { fill: { color: bg }, color: COLORS.ink } },
        {
          text: `${SHIPMENT_STAGES[o.stageIndex]} · ${o.currentStatus}\n${o.destination}`,
          options: { fill: { color: bg }, color: COLORS.muted },
        },
        { text: o.edd, options: { fill: { color: bg }, color: COLORS.ink, align: 'center' } },
        { text: o.mosImpactLabel, options: { fill: { color: bg }, color: COLORS.slateBlue, bold: true } },
        { text: o.riskTag, options: { fill: { color: bg }, color: rColor, bold: true, align: 'center' } },
      ];
    }),
  ];

  s5.addTable(orderRows, {
    x: 0.45,
    y: 1.2,
    w: 12.43,
    colW: [0.95, 2.75, 3.65, 1.45, 2.48, 1.15],
    fontFace: 'Calibri',
    fontSize: 9,
    border: { pt: 0.5, color: COLORS.border },
    rowH: 0.62,
    valign: 'middle',
  });

  // =========================================================================
  // SLIDE 6: Multi-Month Trajectory & Demand Calendar
  // =========================================================================
  const s6 = pptx.addSlide();
  addExecutiveHeader(
    s6,
    'SMT FIG. T1 & FIG. P2 · PERFORMANCE TRAJECTORY & DEMAND OUTLOOK',
    'Sustained Operational Recovery Against Growing 3.74M Monthly Demand',
    'Jun 2026 – Jan 2027 Trend',
    COLORS.slateBlue
  );

  s6.addText('Corporate KPI Achievement Trend (%)', {
    x: 0.45,
    y: 1.12,
    w: 6.2,
    h: 0.28,
    fontFace: 'Calibri',
    fontSize: 11,
    bold: true,
    color: COLORS.ink,
  });
  s6.addChart(
    pptx.ChartType.line,
    [
      { name: 'Corporate Mean', labels: trajectory.map((t) => t.month), values: trajectory.map((t) => t.corporateMean) },
      { name: 'Logistics', labels: trajectory.map((t) => t.month), values: trajectory.map((t) => t.logistics) },
      { name: 'Procurement', labels: trajectory.map((t) => t.month), values: trajectory.map((t) => t.procurement) },
      { name: 'MIS / IT', labels: trajectory.map((t) => t.month), values: trajectory.map((t) => t.misIt) },
      { name: 'Regulatory', labels: trajectory.map((t) => t.month), values: trajectory.map((t) => t.regulatory) },
    ],
    {
      x: 0.45,
      y: 1.45,
      w: 6.2,
      h: 5.35,
      showLegend: true,
      legendPos: 'b',
      valAxisMinVal: 55,
      valAxisMaxVal: 100,
      chartColors: [COLORS.ink, COLORS.green, COLORS.slateBlue, COLORS.amber, COLORS.crimson],
      catAxisLabelFontSize: 8.5,
      valAxisLabelFontSize: 8.5,
    }
  );

  s6.addText('Monthly National Demand (Million Units) & Key Arrivals', {
    x: 6.9,
    y: 1.12,
    w: 5.95,
    h: 0.28,
    fontFace: 'Calibri',
    fontSize: 11,
    bold: true,
    color: COLORS.ink,
  });
  s6.addChart(
    pptx.ChartType.bar,
    [
      {
        name: 'Monthly Demand (M)',
        labels: demandSeries.map((d) => d.month),
        values: demandSeries.map((d) => d.unitsMillion),
      },
    ],
    {
      x: 6.9,
      y: 1.45,
      w: 5.98,
      h: 2.55,
      barDir: 'col',
      showLegend: false,
      showValue: true,
      chartColors: [COLORS.slateBlue],
      catAxisLabelFontSize: 8.5,
      valAxisLabelFontSize: 8.5,
    }
  );

  const milestoneRows: PptxGenJS.TableRow[] = [
    [
      { text: 'Window', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue } } },
      { text: 'Milestone & Action Impact', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue } } },
    ],
    ...milestones.slice(0, 4).map((m, idx) => {
      const bg = idx % 2 === 1 ? COLORS.lightBg : COLORS.white;
      return [
        { text: m.dateLabel, options: { bold: true, fill: { color: bg }, color: COLORS.ink } },
        { text: `${m.title}: ${m.summary}`, options: { fill: { color: bg }, color: COLORS.muted } },
      ];
    }),
  ];
  s6.addTable(milestoneRows, {
    x: 6.9,
    y: 4.18,
    w: 5.98,
    colW: [1.55, 4.43],
    fontFace: 'Calibri',
    fontSize: 8.5,
    border: { pt: 0.5, color: COLORS.border },
    rowH: 0.52,
    valign: 'middle',
  });

  // =========================================================================
  // SLIDE 7: Departmental Composite Evaluation
  // =========================================================================
  const s7 = pptx.addSlide();
  addExecutiveHeader(
    s7,
    'ACCOUNTABILITY EVALUATION · 60% CORPORATE KPI + 40% ROUTINE TASK EXECUTION',
    `Departmental Composite Performance (${composite.overallCompositePct.toFixed(1)}% Overall)`,
    `Top Function: ${composite.topFunction.shortName}`,
    COLORS.slateBlue
  );

  composite.rows.forEach((row, idx) => {
    const cx = 0.45 + idx * 3.14;
    s7.addShape('roundRect', {
      x: cx,
      y: 1.35,
      w: 3.0,
      h: 2.4,
      fill: { color: COLORS.lightBg },
      line: { color: COLORS.border, width: 0.75 },
    });
    s7.addShape('rect', {
      x: cx,
      y: 1.35,
      w: 3.0,
      h: 0.08,
      fill: { color: COLORS.slateBlue },
      line: { color: COLORS.slateBlue, width: 0 },
    });
    s7.addText(row.shortName, {
      x: cx + 0.16,
      y: 1.54,
      w: 2.68,
      h: 0.28,
      fontFace: 'Calibri',
      fontSize: 11,
      bold: true,
      color: COLORS.slateBlue,
    });
    s7.addText(`${row.compositeScorePct.toFixed(1)}%`, {
      x: cx + 0.16,
      y: 1.88,
      w: 2.68,
      h: 0.58,
      fontFace: 'Calibri',
      fontSize: 28,
      bold: true,
      color: COLORS.ink,
    });
    s7.addText(
      `Owner: ${row.owner}\nKPI Avg: ${row.kpiAvgPct.toFixed(1)}% · Tasks: ${row.tasksApproved}/${row.tasksTotal}\n${row.onTrackCount} On Track · ${row.watchCount} Watch · ${row.atRiskCount} At Risk`,
      {
        x: cx + 0.16,
        y: 2.55,
        w: 2.68,
        h: 1.05,
        fontFace: 'Calibri',
        fontSize: 9.5,
        color: COLORS.muted,
      }
    );
  });

  const compTable: PptxGenJS.TableRow[] = [
    [
      { text: 'Function', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue } } },
      { text: 'Owner', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue } } },
      { text: 'KPI Avg %', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue }, align: 'center' } },
      { text: 'Tasks Verified', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue }, align: 'center' } },
      { text: 'Task Rate', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue }, align: 'center' } },
      { text: 'Composite Score', options: { bold: true, color: COLORS.white, fill: { color: COLORS.slateBlue }, align: 'center' } },
    ],
    ...composite.rows.map((r, idx): PptxGenJS.TableRow => {
      const bg = idx % 2 === 1 ? COLORS.lightBg : COLORS.white;
      return [
        { text: r.shortName, options: { bold: true, fill: { color: bg }, color: COLORS.ink } },
        { text: r.owner, options: { fill: { color: bg }, color: COLORS.ink } },
        { text: `${r.kpiAvgPct.toFixed(1)}%`, options: { fill: { color: bg }, color: COLORS.ink, align: 'center' } },
        { text: `${r.tasksApproved}/${r.tasksTotal}`, options: { fill: { color: bg }, color: COLORS.ink, align: 'center' } },
        { text: `${r.taskRatePct.toFixed(0)}%`, options: { fill: { color: bg }, color: COLORS.green, bold: true, align: 'center' } },
        { text: `${r.compositeScorePct.toFixed(1)}%`, options: { fill: { color: bg }, color: COLORS.slateBlue, bold: true, align: 'center' } },
      ];
    }),
  ];
  s7.addTable(compTable, {
    x: 0.45,
    y: 4.1,
    w: 12.43,
    colW: [2.4, 2.7, 1.8, 1.8, 1.8, 1.93],
    fontFace: 'Calibri',
    fontSize: 10,
    border: { pt: 0.5, color: COLORS.border },
    rowH: 0.48,
    valign: 'middle',
  });

  // =========================================================================
  // SLIDE 8: SMT Escalations, Decisions & Executive Sign-Off
  // =========================================================================
  const s8 = pptx.addSlide();
  addExecutiveHeader(
    s8,
    'SMT DECISIONS, ESCALATIONS & EXECUTIVE SIGN-OFF',
    `${latestReview.period} · Chair: ${latestReview.chair}`,
    `Status: ${latestReview.status}`,
    COLORS.crimson
  );

  s8.addText(latestReview.summary, {
    x: 0.45,
    y: 1.2,
    w: 12.43,
    h: 0.85,
    fontFace: 'Calibri',
    fontSize: 11.5,
    color: COLORS.ink,
    valign: 'top',
  });

  s8.addShape('roundRect', {
    x: 0.45,
    y: 2.15,
    w: 12.43,
    h: 3.55,
    fill: { color: COLORS.lightBg },
    line: { color: COLORS.border, width: 0.75 },
  });
  s8.addText(
    [
      {
        text: 'Required SMT Decisions & Immediate Follow-Up Actions\n\n',
        options: { bold: true, fontSize: 13, color: COLORS.darkCrimson },
      },
      ...latestReview.decisions.map((dec, idx) => ({
        text: `${idx + 1}. ${dec}\n\n`,
        options: { fontSize: 10.5, color: COLORS.ink },
      })),
    ],
    {
      x: 0.7,
      y: 2.32,
      w: 11.9,
      h: 3.25,
      fontFace: 'Calibri',
      valign: 'top',
    }
  );

  const sigCols = [
    'Prepared by: Ahmed Seid (MIS / Operations)',
    `Reviewed by: ${latestReview.chair}`,
    `Date: ${latestReview.recordedDate}`,
  ];
  sigCols.forEach((txt, idx) => {
    const sx = 0.45 + idx * 4.22;
    s8.addShape('rect', {
      x: sx,
      y: 6.15,
      w: 3.9,
      h: 0.015,
      fill: { color: COLORS.muted },
      line: { color: COLORS.muted, width: 0 },
    });
    s8.addText(txt, {
      x: sx,
      y: 6.24,
      w: 3.9,
      h: 0.35,
      fontFace: 'Calibri',
      fontSize: 10,
      color: COLORS.muted,
    });
  });

  return pptx;
}

export async function downloadSmtPresentationPpt(
  payload: SmtPptExportPayload
): Promise<string> {
  const pptx = buildSmtPresentationPpt(payload);
  const suffix = payload.scorecardMode === 'live' ? 'Jan2027_Live' : 'Nov2026_MTD';
  const fileName = `DKT_Ethiopia_SMT_Presentation_${suffix}.pptx`;
  await pptx.writeFile({ fileName });
  return fileName;
}
