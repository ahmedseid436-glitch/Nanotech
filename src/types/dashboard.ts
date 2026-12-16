export type DepartmentKey =
  | 'LOGISTICS & INVENTORY'
  | 'PROCUREMENT'
  | 'REGULATORY AFFAIRS'
  | 'MIS / IT';

export type KpiType = 'CORPORATE' | 'PROCESS';

export type KpiStatus = 'On Track' | 'Watch' | 'At Risk' | 'Pending';

export type ApprovalStatus = 'Verified & Approved' | 'Pending Verification';

export type DatasetPeriod = 'ytd2026_live' | 'jan2027_csv' | 'nov2026_pdf';

export type NavSection =
  | 'overview'
  | 'inventory'
  | 'kpis'
  | 'calculator'
  | 'smt';

export type InventorySheetId = 'weekly' | 'monthly_risk' | 'user_guide';

export type MonthlyRiskClassification = 'HIGH RISK' | 'MEDIUM RISK' | 'LOW RISK';

export interface MonthlyRiskOverride {
  minMosMonths: number;
  movementHistoryNote?: string;
  mitigationAction?: string;
  mitigationOwner?: string;
  targetCompletionDate?: string;
  mitigationStatus?: 'Open' | 'In Progress' | 'Mitigated';
  updatedAt?: string;
  updatedBy?: string;
}

export interface MonthlyRiskAnalysisRow {
  skuId: string;
  productName: string;
  shortName: string;
  abcClass: 'A' | 'B' | 'C';
  unitLabel: string;
  nationalSohUnits: number;
  amcUnits: number;
  minMosMonths: number;
  maxMosMonths: number;
  minQtyUnits: number;
  maxQtyUnits: number;
  currentMos: number;
  pipelineUnits: number;
  totalMos: number;
  gapToMinUnits: number;
  excessOverMaxUnits: number;
  recommendedOrderQty: number;
  riskClassification: MonthlyRiskClassification;
  policyAction: string;
  movementHistoryNote: string;
  mitigationAction: string;
  mitigationOwner: string;
  targetCompletionDate: string;
  mitigationStatus: 'Open' | 'In Progress' | 'Mitigated';
  expiryAlertsCount: number;
  flaggedBatch?: string;
  orderCode?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type AppRoleId =
  | 'admin'
  | 'inventory_fulfillment'
  | 'procurement'
  | 'regulatory_affairs'
  | 'kpi_lead'
  | 'smt_readonly'
  | 'smt_department';

export interface RoleSessionInfo {
  username: string;
  displayName: string;
  role: AppRoleId;
  authProvider: 'credentials' | 'role_portal' | 'google';
  email?: string | null;
  department?: string;
  landingSection: NavSection;
  requiresPasswordUpdate?: boolean;
}

export interface RegisteredUserPublic {
  id: string;
  username: string;
  displayName: string;
  department: string;
  role: Exclude<AppRoleId, 'admin'>;
  landingSection: NavSection;
  active: boolean;
  createdAt: string;
  createdBy: string;
  lastLoginAt?: string;
}

export type SortDirection = 'asc' | 'desc';

export interface SortCriterion<K extends string> {
  key: K;
  direction: SortDirection;
}

export interface KpiHistoricalPoint {
  period: string;
  actualRaw: string;
  achievementPct: number | null;
  targetRaw: string;
  sourceRef?: string;
}

export interface KpiQuarterlyForecast {
  quarter: 'Q1 2027' | 'Q2 2027' | 'Q3 2027' | 'Q4 2027';
  projectedRaw: string;
  projectedAchievementPct: number | null;
  targetRaw: string;
  confidence: 'High' | 'Medium' | 'Needs Intervention' | 'Awaiting Baseline';
  driverNote: string;
}

export interface SmtRosterMember {
  id: string;
  name: string;
  title: string;
  username: string;
  email: string;
  assignedRole: AppRoleId;
  priority: 'Immediate' | 'Standard Rollout';
  accessGranted: boolean;
  orientationStatus: 'Completed' | 'Scheduled' | 'Not Started';
  notes: string;
}

export interface KpiRecord {
  code: string;
  department: DepartmentKey;
  type: KpiType;
  name: string;
  frequency: 'Monthly' | 'Quarterly';
  baseline: string;
  target: string;
  actualRaw: string;
  actualNumeric: number | null;
  achievementPct: number | null;
  trendDeltaPct: number;
  trendSeries: number[];
  status: KpiStatus;
  approval: ApprovalStatus;
  verifiedBy?: string;
  verifiedSourceRef?: string;
  lastVerifiedAt?: string;
  historicalPoints?: KpiHistoricalPoint[];
  quarterlyForecasts?: KpiQuarterlyForecast[];
  dataSource: string;
  owner: string;
  executiveAccountable: string;
  remark: string;
}

export interface RegionalStockBalance {
  branch: string;
  sohUnits: number;
  monthlyDemand: number;
  mos: number;
  status: 'Stockout' | 'Critical' | 'Watch' | 'Healthy' | 'Overstock';
}

export interface StockSku {
  id: string;
  name: string;
  shortName: string;
  abcClass: 'A' | 'B' | 'C';
  unitLabel: string;
  orderCode?: string;
  nationalSohUnits: number;
  amcUnits: number;
  nationalMos: number;
  pipelineUnits: number;
  pipelineMos: number;
  totalMos: number;
  riskLevel: 'High Risk' | 'Watch' | 'Low Risk' | 'Overstock';
  expiryAlertsCount: number;
  flaggedBatch?: string;
  actionNote: string;
  regions: RegionalStockBalance[];
}

export type ShipmentStageIndex = 0 | 1 | 2 | 3 | 4 | 5;

export interface ProcurementOrder {
  orderCode: string;
  skuId: string;
  skuName: string;
  abcClass: 'A';
  quantityLabel: string;
  quantityUnits: number;
  riskTag: 'HIGH RISK' | 'WATCH' | 'LOW RISK';
  origin: string;
  currentStatus: string;
  destination: string;
  stageIndex: ShipmentStageIndex; // 0: Plan/LC, 1: PO Issued, 2: In Transit, 3: At Port, 4: To DKT Central WH, 5: Received
  edd: string;
  mosImpactLabel: string;
  mosDelta: number;
  actionGuidance: string;
  estimatedValueUsd?: number;
}

export interface DemandMonthPoint {
  month: string;
  unitsMillion: number;
  targetMillion: number;
}

export interface PipelineMilestone {
  id: string;
  dateLabel: string;
  title: string;
  category: 'Port & DKT Central WH' | 'Procurement' | 'Regulatory' | 'MIS / IT' | 'Expiry';
  severity: 'critical' | 'watch' | 'nominal';
  summary: string;
  actionImpact: string;
}

export interface MonthlyTrajectoryPoint {
  month: string;
  corporateMean: number;
  logistics: number;
  procurement: number;
  regulatory: number;
  misIt: number;
  target: number;
}

export interface MonthlySpendPoint {
  month: string;
  procurementSpendUsd: number;
  operationalSpendUsd: number;
  budgetCapUsd: number;
  sourceRef?: string;
}

export interface RoutineTaskRecord {
  id: string;
  title: string;
  department: DepartmentKey;
  owner: string;
  cadence: 'Daily' | 'Monthly';
  completed: boolean;
  verified: boolean;
  connectedKpis: string[];
}

export interface SmtReviewRecord {
  id: string;
  period: string;
  chair: string;
  status: 'Action Required' | 'Approved' | 'In Review';
  summary: string;
  decisions: string[];
  recordedBy: string;
  recordedDate: string;
}

export interface KpiFormulaInput {
  key: string;
  label: string;
  defaultValue: number;
  min: number;
  max: number;
  step: number;
  unit: string;
}

export interface KpiFormulaSpec {
  code: string;
  title: string;
  department: DepartmentKey;
  slaLabel: string;
  formulaLeft: string;
  numeratorLabel: string;
  denominatorLabel: string;
  multiplierText?: string;
  achievementRuleText: string;
  thresholdRuleText: string;
  sourceSystem: string;
  methodologyScope: string;
  baselineText: string;
  direction: 'lower_better' | 'higher_better';
  targetValue: number;
  unitSuffix: string;
  inputs: KpiFormulaInput[];
}

export interface DepartmentCompositeRow {
  department: DepartmentKey;
  shortName: string;
  owner: string;
  kpiVerifiedCount: number;
  kpiTotalCount: number;
  kpiAvgPct: number;
  onTrackCount: number;
  watchCount: number;
  atRiskCount: number;
  tasksApproved: number;
  tasksTotal: number;
  taskRatePct: number;
  compositeScorePct: number;
}

export interface KpiStatusOverridePayload {
  actualRaw: string;
  target?: string;
  status: KpiStatus;
  approval: ApprovalStatus;
  verifiedSourceRef: string;
  historicalPoints: KpiHistoricalPoint[];
  remark: string;
  updatedAt: string;
}

export interface ThresholdRuleConfigPayload {
  enabled: boolean;
  kpiCriticalPct: number;
  kpiWatchPct: number;
  stockCriticalMos: number;
  stockWatchMos: number;
  expiryAlertLimit?: number;
  notifyOnZeroBranchStockout?: boolean;
  perKpiMinPct: Record<string, number>;
}

export interface WorkspaceActivityEntry {
  id: string;
  username: string;
  displayName: string;
  role: AppRoleId;
  action: string;
  timestamp: string;
}

export type MonitoringRiskStatus = 'HIGH RISK' | 'MEDIUM RISK' | 'LOW RISK';

export interface NationalHubStock {
  adama: number;
  addisAbaba: number;
  direDawa: number;
  hawassa: number;
  bahirDar: number;
  dessie: number;
  jimma: number;
  centerSoh: number;
}

export interface NationalMonthlySales {
  jan2026: number;
  feb2026: number;
  mar2026: number;
  apr2026: number;
  may2026: number;
  jun2026: number;
  jul26: number;
  aug26: number;
  sep26: number;
  oct26: number;
  nov26: number;
}

export interface NationalMonitoringRow {
  id: string;
  sNo: number;
  itemName: string;
  unit: string;
  abcClass: 'A' | 'B' | 'C';
  hubs: NationalHubStock;
  nationalStock: number;
  expiryDate: string;
  monthlySales: NationalMonthlySales;
  averageSales: number;
  averageSalesOverride?: number | null;
  dosDays: number;
  adAmc: number;
  projectedOutOfStockDate: string;
  centralMos: number;
  nationalMos: number;
  pipelineQuantity: number;
  pipelineStatus: string;
  edd: string;
  prRequestedDate?: string;
  centralWhReceivedDate?: string;
  procurementLeadTimeDays?: number | null;
  pipelineMos: number;
  totalMos: number;
  minMos: number;
  maxMos: number;
  riskStatus: MonitoringRiskStatus;
  supplier: string;
  countryOfOrigin: string;
  mitigationPlan: string;
  riskResponseStatus: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface SharedWorkspaceSnapshot {
  serverBootId?: string;
  version: number;
  datasetPeriod: DatasetPeriod;
  liveCsvKpis: KpiRecord[] | null;
  uploadedFileName: string | null;
  approvalOverrides: Record<string, ApprovalStatus>;
  kpiStatusOverrides: Record<string, KpiStatusOverridePayload>;
  scenarioOverrides: Record<string, string>;
  skus: StockSku[];
  orders: ProcurementOrder[];
  monitoringRows?: NationalMonitoringRow[];
  inventoryMeta: {
    hasLiveEdits: boolean;
    importStatusLabel: string | null;
  };
  tasks: RoutineTaskRecord[];
  reviews: SmtReviewRecord[];
  monthlySpend: MonthlySpendPoint[];
  monthlyRiskOverrides?: Record<string, MonthlyRiskOverride>;
  thresholdConfig: ThresholdRuleConfigPayload;
  lastUpdatedBy: WorkspaceActivityEntry | null;
  activityFeed: WorkspaceActivityEntry[];
}

export type WorkspaceMutationAction =
  | { type: 'SYNC_NOV_2026_REF' }
  | { type: 'DATASET_PERIOD_CHANGE'; datasetPeriod: DatasetPeriod }
  | { type: 'KPI_STATUS_UPSERT'; code: string; update: KpiStatusOverridePayload }
  | { type: 'KPI_STATUS_RESET'; code: string }
  | { type: 'KPI_APPROVAL_TOGGLE'; code: string; approval: ApprovalStatus }
  | { type: 'KPI_SCENARIO_APPLY'; code: string; formattedActual: string }
  | { type: 'KPI_CSV_UPLOAD'; kpis: KpiRecord[]; fileName: string }
  | { type: 'KPI_CSV_RESET' }
  | { type: 'STOCK_UPDATE'; skus: StockSku[]; summaryLabel: string }
  | {
      type: 'PIPELINE_UPDATE';
      orders: ProcurementOrder[];
      skus: StockSku[];
      summaryLabel: string;
    }
  | {
      type: 'MONITORING_ROWS_SAVE';
      rows: NationalMonitoringRow[];
      skus: StockSku[];
      orders: ProcurementOrder[];
      summaryLabel: string;
    }
  | { type: 'INVENTORY_CLEAR' }
  | { type: 'MONTHLY_RISK_UPSERT'; skuId: string; override: MonthlyRiskOverride }
  | {
      type: 'MONTHLY_RISK_BULK_SAVE';
      overrides: Record<string, MonthlyRiskOverride>;
      skus?: StockSku[];
      summaryLabel?: string;
    }
  | { type: 'TASK_TOGGLE'; taskId: string }
  | { type: 'SMT_REVIEW_ADD'; review: Omit<SmtReviewRecord, 'id'> }
  | { type: 'SMT_DECISION_ADD'; reviewId: string; decisionText: string }
  | { type: 'MONTHLY_SPEND_SAVE'; monthlySpend: MonthlySpendPoint[]; summaryLabel?: string }
  | { type: 'THRESHOLD_CONFIG_SAVE'; thresholdConfig: ThresholdRuleConfigPayload }
  | { type: 'WORKSPACE_RESET_CLEAN' };

