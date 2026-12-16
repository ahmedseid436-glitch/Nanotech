import type { KpiRecord, StockSku } from '../types/dashboard';

export interface ThresholdAlertConfig {
  enabled: boolean;
  kpiCriticalPct: number;
  kpiWatchPct: number;
  stockCriticalMos: number;
  stockWatchMos: number;
  expiryAlertLimit: number;
  notifyOnZeroBranchStockout: boolean;
  perKpiMinPct: Record<string, number>;
}

export type AlertSeverity = 'critical' | 'warning';

export type AlertCategory = 'kpi' | 'stock_mos' | 'branch_stockout' | 'expiry';

export interface ThresholdAlertItem {
  id: string;
  category: AlertCategory;
  severity: AlertSeverity;
  code: string;
  title: string;
  currentValueLabel: string;
  thresholdLabel: string;
  ownerOrLocation: string;
  detail: string;
  targetType: 'kpi' | 'sku';
  targetId: string;
}

export const DEFAULT_THRESHOLD_CONFIG: ThresholdAlertConfig = {
  enabled: true,
  kpiCriticalPct: 80,
  kpiWatchPct: 90,
  stockCriticalMos: 2.0,
  stockWatchMos: 5.0,
  expiryAlertLimit: 15,
  notifyOnZeroBranchStockout: true,
  perKpiMinPct: {},
};

export interface ThresholdValidationResult {
  valid: boolean;
  error: string | null;
}

export function validateThresholdConfig(
  config: ThresholdAlertConfig
): ThresholdValidationResult {
  if (
    !Number.isFinite(config.kpiCriticalPct) ||
    !Number.isFinite(config.kpiWatchPct) ||
    config.kpiCriticalPct < 10 ||
    config.kpiCriticalPct > 99 ||
    config.kpiWatchPct < 15 ||
    config.kpiWatchPct > 100
  ) {
    return {
      valid: false,
      error: 'KPI achievement thresholds must be between 10% and 100%.',
    };
  }
  if (config.kpiCriticalPct >= config.kpiWatchPct) {
    return {
      valid: false,
      error: 'Critical KPI achievement boundary must be lower than the Warning boundary.',
    };
  }
  if (
    !Number.isFinite(config.stockCriticalMos) ||
    !Number.isFinite(config.stockWatchMos) ||
    config.stockCriticalMos < 0.2 ||
    config.stockCriticalMos > 10 ||
    config.stockWatchMos < 0.5 ||
    config.stockWatchMos > 18
  ) {
    return {
      valid: false,
      error: 'Stock MOS thresholds must be between 0.2 and 18 months.',
    };
  }
  if (config.stockCriticalMos >= config.stockWatchMos) {
    return {
      valid: false,
      error: 'Critical stock-out MOS must be lower than the Watch/Policy Min MOS.',
    };
  }
  if (!Number.isFinite(config.expiryAlertLimit) || config.expiryAlertLimit < 1 || config.expiryAlertLimit > 100) {
    return {
      valid: false,
      error: 'Expiry alert limit must be between 1 and 100.',
    };
  }
  for (const [code, val] of Object.entries(config.perKpiMinPct)) {
    if (!Number.isFinite(val) || val < 10 || val > 100) {
      return {
        valid: false,
        error: `Custom threshold for ${code} must be between 10% and 100%.`,
      };
    }
  }
  return { valid: true, error: null };
}

export function evaluateThresholdAlerts(
  kpis: KpiRecord[],
  skus: StockSku[],
  config: ThresholdAlertConfig
): ThresholdAlertItem[] {
  if (!config.enabled) return [];

  const alerts: ThresholdAlertItem[] = [];

  // 1. Corporate KPI Achievement Threshold Breaches
  for (const kpi of kpis) {
    if (kpi.type !== 'CORPORATE' || kpi.achievementPct === null) continue;
    const customCrit = config.perKpiMinPct[kpi.code];
    const effectiveCrit =
      typeof customCrit === 'number' && Number.isFinite(customCrit)
        ? customCrit
        : config.kpiCriticalPct;

    if (kpi.achievementPct < effectiveCrit) {
      alerts.push({
        id: `kpi-${kpi.code}`,
        category: 'kpi',
        severity: 'critical',
        code: kpi.code,
        title: `${kpi.code} · ${kpi.name}`,
        currentValueLabel: `${kpi.achievementPct}% Ach (${kpi.actualRaw})`,
        thresholdLabel: `< ${effectiveCrit}% critical${customCrit !== undefined ? ' (custom)' : ''}`,
        ownerOrLocation: kpi.owner,
        detail: `Actual ${kpi.actualRaw} vs Target ${kpi.target}. Crossed critical boundary by ${effectiveCrit - kpi.achievementPct} pts.`,
        targetType: 'kpi',
        targetId: kpi.code,
      });
    } else if (kpi.achievementPct < config.kpiWatchPct) {
      alerts.push({
        id: `kpi-${kpi.code}`,
        category: 'kpi',
        severity: 'warning',
        code: kpi.code,
        title: `${kpi.code} · ${kpi.name}`,
        currentValueLabel: `${kpi.achievementPct}% Ach (${kpi.actualRaw})`,
        thresholdLabel: `< ${config.kpiWatchPct}% watch`,
        ownerOrLocation: kpi.owner,
        detail: `Actual ${kpi.actualRaw} vs Target ${kpi.target}. Monitor before monthly SMT lock.`,
        targetType: 'kpi',
        targetId: kpi.code,
      });
    }
  }

  // 2. Inventory National MOS Stock-Out Risk Breaches
  for (const sku of skus) {
    if (sku.nationalMos < config.stockCriticalMos) {
      alerts.push({
        id: `mos-${sku.id}`,
        category: 'stock_mos',
        severity: 'critical',
        code: sku.orderCode ?? 'NO-PO',
        title: `${sku.name} — Critical Stock-Out Risk`,
        currentValueLabel: `${sku.nationalMos.toFixed(2)} mo SOH`,
        thresholdLabel: `< ${config.stockCriticalMos.toFixed(1)} mo critical`,
        ownerOrLocation: 'National SOH · DKT Central Warehouse & Regions',
        detail:
          sku.pipelineMos > 0
            ? `Incoming pipeline adds +${sku.pipelineMos.toFixed(2)} mo (Post-pipeline ${sku.totalMos.toFixed(2)} mo).`
            : 'Zero incoming pipeline — immediate SMT emergency requisition required.',
        targetType: 'sku',
        targetId: sku.id,
      });
    } else if (sku.nationalMos < config.stockWatchMos) {
      alerts.push({
        id: `mos-${sku.id}`,
        category: 'stock_mos',
        severity: 'warning',
        code: sku.orderCode ?? 'STOCK',
        title: `${sku.name} — Below Policy Min MOS`,
        currentValueLabel: `${sku.nationalMos.toFixed(2)} mo SOH`,
        thresholdLabel: `< ${config.stockWatchMos.toFixed(1)} mo min`,
        ownerOrLocation: 'National SOH',
        detail: `Below ${config.stockWatchMos.toFixed(1)} mo policy minimum; post-pipeline coverage ${sku.totalMos.toFixed(2)} mo.`,
        targetType: 'sku',
        targetId: sku.id,
      });
    }

    // 3. Regional Zero-SOH Branch Stockout Alerts
    if (config.notifyOnZeroBranchStockout) {
      const zeroBranches = sku.regions.filter((r) => r.sohUnits === 0);
      if (zeroBranches.length > 0) {
        const names = zeroBranches.map((b) => b.branch).slice(0, 3).join(', ');
        const extra = zeroBranches.length > 3 ? ` +${zeroBranches.length - 3} more` : '';
        alerts.push({
          id: `branch-${sku.id}`,
          category: 'branch_stockout',
          severity: zeroBranches.length >= 3 ? 'critical' : 'warning',
          code: '0-SOH',
          title: `${sku.shortName} — ${zeroBranches.length} Regional Branch Stockout${zeroBranches.length > 1 ? 's' : ''}`,
          currentValueLabel: `${zeroBranches.length} branches at 0 units`,
          thresholdLabel: '0 SOH boundary',
          ownerOrLocation: `${names}${extra}`,
          detail: sku.actionNote,
          targetType: 'sku',
          targetId: sku.id,
        });
      }
    }
  }

  // 4. Portfolio Expiry Alerts Boundary
  const totalExpiry = skus.reduce((acc, s) => acc + s.expiryAlertsCount, 0);
  if (totalExpiry >= config.expiryAlertLimit) {
    alerts.push({
      id: 'expiry-portfolio',
      category: 'expiry',
      severity: 'warning',
      code: 'EXPIRY',
      title: `Portfolio High-Risk Expiry Watch (${totalExpiry} Alerts)`,
      currentValueLabel: `${totalExpiry} active alerts`,
      thresholdLabel: `≥ ${config.expiryAlertLimit} limit`,
      ownerOrLocation: 'Flagged: MVA & Batch #SK-2409',
      detail: 'Execute FEFO dispatch priority ahead of Jul–Aug 2027 expiry window to hold K12 wastage at 0%.',
      targetType: 'sku',
      targetId: 'safe-t-kit',
    });
  }

  // Sort critical first, then by category priority
  const sevWeight: Record<AlertSeverity, number> = { critical: 0, warning: 1 };
  const catWeight: Record<AlertCategory, number> = {
    kpi: 0,
    stock_mos: 1,
    branch_stockout: 2,
    expiry: 3,
  };

  return alerts.sort((a, b) => {
    const sevDiff = sevWeight[a.severity] - sevWeight[b.severity];
    if (sevDiff !== 0) return sevDiff;
    return catWeight[a.category] - catWeight[b.category];
  });
}
