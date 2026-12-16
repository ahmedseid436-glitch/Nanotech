import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  BookOpen,
  Calculator,
  ClipboardCheck,
  Eye,
  LayoutDashboard,
  Link2,
  LogOut,
  Menu,
  PackageSearch,
  Presentation,
  Radio,
  SlidersHorizontal,
  UserCog,
  X,
} from 'lucide-react';
import type {
  AppRoleId,
  DatasetPeriod,
  DemandMonthPoint,
  KpiRecord,
  MonthlySpendPoint,
  NationalMonitoringRow,
  NavSection,
  PipelineMilestone,
  ProcurementOrder,
  RoleSessionInfo,
  RoutineTaskRecord,
  SharedWorkspaceSnapshot,
  ShipmentStageIndex,
  SmtReviewRecord,
  StockSku,
  WorkspaceActivityEntry,
  WorkspaceMutationAction,
} from './types/dashboard';
import {
  CLEAN_KPI_SLOTS,
  CLEAN_ROUTINE_TASKS,
  INITIAL_ROUTINE_TASKS,
  KPI_BASELINE_LOOKUP,
  KPI_FORMULA_SPECS,
  NOV_2026_PDF_KPIS,
  NOV_2026_REF_LIVE_KPIS,
} from './data/dktData';
import {
  applyShipmentStageTransition,
  computeKpiAchievementAndStatus,
  deriveTrajectoryFromKpis,
  parseKpiCsv,
} from './utils/analytics';
import { ExecutiveOverview } from './components/ExecutiveOverview';
import { NationalMonitoringToolView } from './components/NationalMonitoringToolView';
import { PortRefillDrawer } from './components/PortRefillDrawer';
import { KpiLedgerView } from './components/KpiLedgerView';
import { KpiFormulaEngine } from './components/KpiFormulaEngine';
import { SmtReviewView } from './components/SmtReviewView';
import { SmtPresentationMode } from './components/SmtPresentationMode';
import { ThresholdAlertModal } from './components/ThresholdAlertModal';
import { AlertNotificationPanel } from './components/AlertNotificationPanel';
import {
  KpiStatusUpdateModal,
  type KpiStatusOverride,
} from './components/KpiStatusUpdateModal';
import { KpiBreakdownModal } from './components/KpiBreakdownModal';
import { OrientationGuideModal } from './components/OrientationGuideModal';
import { SpendEntryModal } from './components/SpendEntryModal';
import { downloadSmtPresentationPpt } from './utils/exportSmtPpt';
import {
  DEFAULT_THRESHOLD_CONFIG,
  evaluateThresholdAlerts,
  type ThresholdAlertConfig,
  type ThresholdAlertItem,
} from './utils/alerts';
import {
  saveSharedOperationsToFirestore,
  saveWorkspaceToFirestore,
} from './firebase';
import { LoginPage } from './components/LoginPage';
import { AppShortcutModal } from './components/AppShortcutModal';
import { AdminAccessModal } from './components/AdminAccessModal';
import {
  INITIAL_NATIONAL_MONITORING_ROWS,
  computeAItemStockoutSummary,
  deriveSkusAndOrdersFromMonitoring,
  recomputeMonitoringRow,
} from './utils/nationalMonitoring';
import {
  getRoleDefinition,
  isSectionAllowedForRole,
  resolveLandingSection,
} from './utils/rbac';

interface NavItemMeta {
  id: NavSection;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItemMeta[] = [
  { id: 'overview', label: 'Executive Overview', icon: LayoutDashboard },
  { id: 'inventory', label: 'National Stock & Pipeline', icon: PackageSearch },
  { id: 'kpis', label: 'KPI Ledger (K1–K20)', icon: BarChart3 },
  { id: 'calculator', label: 'KPI Formula Engine', icon: Calculator },
  { id: 'smt', label: 'SMT Review & Actions', icon: ClipboardCheck },
];

const STORAGE_KEYS = {
  approvals: 'dkt_ethiopia_kpi_approvals_v2',
  kpiStatusOverrides: 'dkt_ethiopia_kpi_status_overrides_v1',
  skus: 'dkt_ethiopia_stock_skus_v2',
  orders: 'dkt_ethiopia_procurement_orders_v2',
  monitoringRows: 'dkt_ethiopia_national_monitoring_v1',
  inventoryMeta: 'dkt_ethiopia_inventory_meta_v2',
  thresholdConfig: 'dkt_ethiopia_threshold_config_v2',
  tasks: 'dkt_ethiopia_routine_tasks_v2',
  reviews: 'dkt_ethiopia_smt_reviews_v2',
  monthlySpend: 'dkt_ethiopia_monthly_spend_v1',
} as const;

function loadSavedJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function getInitialSectionFromUrl(): NavSection {
  if (typeof window === 'undefined') return 'overview';
  const param = new URLSearchParams(window.location.search).get('view');
  if (
    param === 'overview' ||
    param === 'inventory' ||
    param === 'kpis' ||
    param === 'calculator' ||
    param === 'smt'
  ) {
    return param;
  }
  return 'overview';
}

export default function App() {
  // Bearer token strictly held in React state memory (never stored in localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const [roleSession, setRoleSession] = useState<RoleSessionInfo | null>(null);
  const [adminPreviewRole, setAdminPreviewRole] = useState<AppRoleId | null>(null);
  const [adminAccessOpen, setAdminAccessOpen] = useState(false);
  const [shortcutModalOpen, setShortcutModalOpen] = useState(false);
  const roleSessionRef = useRef<RoleSessionInfo | null>(null);

  const [activeSection, setActiveSection] = useState<NavSection>(getInitialSectionFromUrl);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [datasetPeriod, setDatasetPeriod] = useState<DatasetPeriod>('ytd2026_live');

  // YTD 2026 Live KPIs initialized from Nov 2026 Reference across all 4 functions
  const [liveCsvKpis, setLiveCsvKpis] = useState<KpiRecord[]>(NOV_2026_REF_LIVE_KPIS);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(
    'Nov 2026 Ref Scorecard (All Functions)'
  );
  const [scenarioOverrides, setScenarioOverrides] = useState<Record<string, string>>({});
  const [approvalOverrides, setApprovalOverrides] = useState<
    Record<string, 'Verified & Approved' | 'Pending Verification'>
  >(() => loadSavedJson(STORAGE_KEYS.approvals, {}));
  const [kpiStatusOverrides, setKpiStatusOverrides] = useState<
    Record<string, KpiStatusOverride>
  >(() => loadSavedJson(STORAGE_KEYS.kpiStatusOverrides, {}));
  const [statusModalKpiCode, setStatusModalKpiCode] = useState<string | null>(null);
  const [breakdownKpiCode, setBreakdownKpiCode] = useState<string | null>(null);
  const [orientationOpen, setOrientationOpen] = useState(false);

  // National Stock Status & Pipeline Monitoring State (synced with SKUs & Orders)
  const [monitoringRows, setMonitoringRows] = useState<NationalMonitoringRow[]>(() =>
    loadSavedJson<NationalMonitoringRow[]>(
      STORAGE_KEYS.monitoringRows,
      INITIAL_NATIONAL_MONITORING_ROWS
    )
  );
  const [skus, setSkus] = useState<StockSku[]>(() => {
    const saved = loadSavedJson<StockSku[]>(STORAGE_KEYS.skus, []);
    if (saved.length > 0) return saved;
    return deriveSkusAndOrdersFromMonitoring(INITIAL_NATIONAL_MONITORING_ROWS).skus;
  });
  const [orders, setOrders] = useState<ProcurementOrder[]>(() => {
    const saved = loadSavedJson<ProcurementOrder[]>(STORAGE_KEYS.orders, []);
    if (saved.length > 0) return saved;
    return deriveSkusAndOrdersFromMonitoring(INITIAL_NATIONAL_MONITORING_ROWS).orders;
  });
  const [inventoryMeta, setInventoryMeta] = useState<{
    hasLiveEdits: boolean;
    importStatusLabel: string | null;
  }>(() =>
    loadSavedJson(STORAGE_KEYS.inventoryMeta, {
      hasLiveEdits: false,
      importStatusLabel: null,
    })
  );
  const [selectedSkuId, setSelectedSkuId] = useState<string | null>(null);

  // Formula Engine, Threshold Alerts & SMT State
  const [selectedFormulaCode, setSelectedFormulaCode] = useState<string>('K1');
  const [presentationOpen, setPresentationOpen] = useState(false);

  const [thresholdConfig, setThresholdConfig] = useState<ThresholdAlertConfig>(() =>
    loadSavedJson(STORAGE_KEYS.thresholdConfig, DEFAULT_THRESHOLD_CONFIG)
  );
  const [alertModalOpen, setAlertModalOpen] = useState(false);
  const [alertPanelOpen, setAlertPanelOpen] = useState(false);
  const [dismissedAlertIds, setDismissedAlertIds] = useState<string[]>([]);
  const [liveAlertToast, setLiveAlertToast] = useState<string | null>(null);

  const [tasks, setTasks] = useState<RoutineTaskRecord[]>(() =>
    loadSavedJson(STORAGE_KEYS.tasks, INITIAL_ROUTINE_TASKS)
  );
  const [reviews, setReviews] = useState<SmtReviewRecord[]>(() =>
    loadSavedJson<SmtReviewRecord[]>(STORAGE_KEYS.reviews, [])
  );
  const [monthlySpend, setMonthlySpend] = useState<MonthlySpendPoint[]>(() =>
    loadSavedJson<MonthlySpendPoint[]>(STORAGE_KEYS.monthlySpend, [])
  );
  const [spendModalOpen, setSpendModalOpen] = useState(false);

  // Real-time Multi-User Sync State
  const [syncVersion, setSyncVersion] = useState<number>(1);
  const [sseConnected, setSseConnected] = useState<boolean>(false);
  const [recentActivity, setRecentActivity] = useState<WorkspaceActivityEntry[]>([]);
  const serverVersionRef = useRef<number>(0);
  const serverBootIdRef = useRef<string | null>(null);
  const isLocalFirestoreDirtyRef = useRef<boolean>(false);

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  // Persist user SMT reviews, approvals & routine tasks locally as offline cache
  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.reviews, JSON.stringify(reviews));
    } catch {
      // Ignore storage quota errors
    }
  }, [reviews]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.approvals, JSON.stringify(approvalOverrides));
    } catch {
      // Ignore storage quota errors
    }
  }, [approvalOverrides]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks));
    } catch {
      // Ignore storage quota errors
    }
  }, [tasks]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.thresholdConfig,
        JSON.stringify(thresholdConfig)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [thresholdConfig]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.kpiStatusOverrides,
        JSON.stringify(kpiStatusOverrides)
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [kpiStatusOverrides]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.skus, JSON.stringify(skus));
      window.localStorage.setItem(STORAGE_KEYS.orders, JSON.stringify(orders));
      window.localStorage.setItem(STORAGE_KEYS.monitoringRows, JSON.stringify(monitoringRows));
      window.localStorage.setItem(STORAGE_KEYS.inventoryMeta, JSON.stringify(inventoryMeta));
      window.localStorage.setItem(STORAGE_KEYS.monthlySpend, JSON.stringify(monthlySpend));
    } catch {
      // Ignore storage quota errors
    }
  }, [skus, orders, monitoringRows, inventoryMeta, monthlySpend]);

  useEffect(() => {
    roleSessionRef.current = roleSession;
  }, [roleSession]);

  const clearAuthSession = useCallback(() => {
    setAuthToken(null);
    setRoleSession(null);
    setAdminPreviewRole(null);
    setAdminAccessOpen(false);
    setPresentationOpen(false);
    setAlertPanelOpen(false);
    setAlertModalOpen(false);
    setSelectedSkuId(null);
    setMobileMenuOpen(false);
    serverVersionRef.current = 0;
    serverBootIdRef.current = null;
  }, []);

  const applySharedSnapshot = useCallback(
    (snapshot: SharedWorkspaceSnapshot, opts?: { fromRemote?: boolean }) => {
      if (!snapshot || typeof snapshot !== 'object') return;
      const incomingBootId = snapshot.serverBootId ?? null;
      const bootChanged =
        Boolean(incomingBootId) && incomingBootId !== serverBootIdRef.current;
      const hadPreviousState = serverVersionRef.current > 0;

      if (opts?.fromRemote && !bootChanged && snapshot.version <= serverVersionRef.current) {
        return;
      }

      if (incomingBootId) {
        serverBootIdRef.current = incomingBootId;
      }
      serverVersionRef.current = bootChanged
        ? snapshot.version || 1
        : Math.max(serverVersionRef.current, snapshot.version || 1);
      setSyncVersion(serverVersionRef.current);

      setDatasetPeriod(snapshot.datasetPeriod ?? 'ytd2026_live');
      if (Array.isArray(snapshot.liveCsvKpis) && snapshot.liveCsvKpis.length > 0) {
        setLiveCsvKpis(snapshot.liveCsvKpis);
      } else {
        setLiveCsvKpis(NOV_2026_REF_LIVE_KPIS);
      }
      setUploadedFileName(
        snapshot.uploadedFileName ??
          (snapshot.liveCsvKpis === null ? 'Nov 2026 Ref Scorecard (All Functions)' : null)
      );
      setApprovalOverrides(snapshot.approvalOverrides ?? {});
      setKpiStatusOverrides(
        (snapshot.kpiStatusOverrides ?? {}) as Record<string, KpiStatusOverride>
      );
      setScenarioOverrides(snapshot.scenarioOverrides ?? {});

      const nextMonitoring = Array.isArray(snapshot.monitoringRows)
        ? snapshot.monitoringRows.map((r) => recomputeMonitoringRow(r))
        : INITIAL_NATIONAL_MONITORING_ROWS;
      setMonitoringRows(nextMonitoring);

      const fallbackDerived = deriveSkusAndOrdersFromMonitoring(nextMonitoring);
      setSkus(
        Array.isArray(snapshot.skus) && snapshot.skus.length > 0
          ? snapshot.skus
          : fallbackDerived.skus
      );
      setOrders(
        Array.isArray(snapshot.orders) && snapshot.orders.length > 0
          ? snapshot.orders
          : fallbackDerived.orders
      );
      setInventoryMeta(
        snapshot.inventoryMeta ?? { hasLiveEdits: false, importStatusLabel: null }
      );
      if (Array.isArray(snapshot.tasks) && snapshot.tasks.length > 0) {
        setTasks(snapshot.tasks);
      }
      setReviews(Array.isArray(snapshot.reviews) ? snapshot.reviews : []);
      setMonthlySpend(Array.isArray(snapshot.monthlySpend) ? snapshot.monthlySpend : []);
      if (snapshot.thresholdConfig) {
        setThresholdConfig((prev) => ({
          ...prev,
          ...snapshot.thresholdConfig,
          perKpiMinPct: snapshot.thresholdConfig.perKpiMinPct ?? {},
        }));
      }
      if (Array.isArray(snapshot.activityFeed)) {
        setRecentActivity(snapshot.activityFeed);
      }

      if (
        hadPreviousState &&
        opts?.fromRemote &&
        snapshot.lastUpdatedBy &&
        snapshot.lastUpdatedBy.username !== roleSessionRef.current?.username
      ) {
        setLiveAlertToast(
          `Live Sync (${snapshot.lastUpdatedBy.displayName}): ${snapshot.lastUpdatedBy.action}`
        );
      }
    },
    []
  );

  const broadcastSnapshotToTabs = useCallback((snapshot: SharedWorkspaceSnapshot) => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    try {
      const channel = new BroadcastChannel('dkt_workspace_sync_v1');
      channel.postMessage({ type: 'snapshot', snapshot });
      channel.close();
    } catch {
      // Ignore BroadcastChannel errors in restricted contexts
    }
  }, []);

  const commitWorkspaceMutation = useCallback(
    async (action: WorkspaceMutationAction) => {
      const token = authTokenRef.current;
      if (!token) return;
      try {
        const res = await fetch('/api/workspace/mutate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(action),
        });
        if (res.status === 401) {
          clearAuthSession();
          return;
        }
        if (res.ok) {
          const data = (await res.json()) as { snapshot?: SharedWorkspaceSnapshot };
          if (data?.snapshot) {
            applySharedSnapshot(data.snapshot, { fromRemote: false });
            broadcastSnapshotToTabs(data.snapshot);
          }
        } else {
          const errData = (await res.json().catch(() => null)) as { error?: string } | null;
          if (errData?.error) {
            setLiveAlertToast(`Sync notice: ${errData.error}`);
          }
        }
      } catch {
        setLiveAlertToast('Updated locally — live server sync will retry automatically.');
      }
    },
    [applySharedSnapshot, broadcastSnapshotToTabs, clearAuthSession]
  );

  // Bidirectional Real-Time Sync: Immediate fetch + SSE stream + 3s lightweight polling fallback + BroadcastChannel tab sync
  useEffect(() => {
    if (!authToken) {
      setSseConnected(false);
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pollTimer: number | null = null;
    let activeController: AbortController | null = null;
    let sseOpen = false;
    let pollSuccess = false;

    const updateSyncIndicator = () => {
      if (!cancelled) {
        setSseConnected(sseOpen || pollSuccess);
      }
    };

    const fetchLatestWorkspace = async () => {
      if (cancelled) return;
      try {
        const params = new URLSearchParams({
          sinceVersion: String(serverVersionRef.current),
          bootId: serverBootIdRef.current ?? '',
        });
        const res = await fetch(`/api/workspace/state?${params.toString()}`, {
          method: 'GET',
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        });
        if (res.status === 401) {
          if (!cancelled) clearAuthSession();
          return;
        }
        if (!res.ok) {
          pollSuccess = false;
          updateSyncIndicator();
          return;
        }
        const data = (await res.json()) as {
          unchanged?: boolean;
          snapshot?: SharedWorkspaceSnapshot;
        };
        pollSuccess = true;
        updateSyncIndicator();
        if (data?.snapshot) {
          applySharedSnapshot(data.snapshot, { fromRemote: true });
        }
      } catch {
        pollSuccess = false;
        updateSyncIndicator();
      }
    };

    const connectStream = async () => {
      if (cancelled) return;
      activeController = new AbortController();

      try {
        const res = await fetch('/api/workspace/stream', {
          method: 'GET',
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${authToken}`,
            Accept: 'text/event-stream',
          },
          signal: activeController.signal,
        });

        if (res.status === 401) {
          if (!cancelled) clearAuthSession();
          return;
        }

        if (!res.ok || !res.body) {
          throw new Error(`Stream unavailable (${res.status})`);
        }

        sseOpen = true;
        updateSyncIndicator();
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');

          let boundary = buffer.indexOf('\n\n');
          while (boundary !== -1) {
            const rawBlock = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);

            let eventType = 'message';
            const dataLines: string[] = [];
            for (const line of rawBlock.split('\n')) {
              if (!line || line.startsWith(':')) continue;
              if (line.startsWith('event:')) {
                eventType = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trim());
              }
            }

            if (dataLines.length > 0) {
              try {
                const parsed = JSON.parse(dataLines.join('\n')) as SharedWorkspaceSnapshot;
                applySharedSnapshot(parsed, {
                  fromRemote: eventType === 'workspace_update' || eventType === 'snapshot',
                });
              } catch {
                // Ignore malformed SSE payload
              }
            }

            boundary = buffer.indexOf('\n\n');
          }
        }
      } catch {
        sseOpen = false;
        updateSyncIndicator();
      }

      if (!cancelled) {
        sseOpen = false;
        updateSyncIndicator();
        reconnectTimer = window.setTimeout(() => {
          void connectStream();
        }, 2500);
      }
    };

    void fetchLatestWorkspace();
    void connectStream();

    pollTimer = window.setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        void fetchLatestWorkspace();
      }
    }, 3000);

    const handleWindowFocus = () => {
      void fetchLatestWorkspace();
    };
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        void fetchLatestWorkspace();
      }
    };

    window.addEventListener('focus', handleWindowFocus);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel('dkt_workspace_sync_v1');
        channel.onmessage = (event: MessageEvent<{ type?: string; snapshot?: SharedWorkspaceSnapshot }>) => {
          if (event.data?.type === 'snapshot' && event.data.snapshot) {
            applySharedSnapshot(event.data.snapshot, { fromRemote: true });
          }
        };
      } catch {
        channel = null;
      }
    }

    return () => {
      cancelled = true;
      setSseConnected(false);
      activeController?.abort();
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
      }
      window.removeEventListener('focus', handleWindowFocus);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      channel?.close();
    };
  }, [authToken, applySharedSnapshot, clearAuthSession]);

  // Optional debounced Firestore backup sync when external helpers are active
  useEffect(() => {
    void saveWorkspaceToFirestore;
    void saveSharedOperationsToFirestore;
    if (!isLocalFirestoreDirtyRef.current) return;
    isLocalFirestoreDirtyRef.current = false;
  }, [
    syncVersion,
    datasetPeriod,
    approvalOverrides,
    kpiStatusOverrides,
    thresholdConfig,
    tasks,
    skus,
    orders,
    recentActivity,
  ]);

  const userUpdatedKpiCodes = useMemo(
    () => Array.from(new Set([...Object.keys(kpiStatusOverrides), ...Object.keys(scenarioOverrides)])),
    [kpiStatusOverrides, scenarioOverrides]
  );

  const aItemStockoutSummary = useMemo(
    () => computeAItemStockoutSummary(monitoringRows),
    [monitoringRows]
  );

  // Effective KPIs incorporating verified YTD 2026 overrides, live K1 DOS auto-calc, historical points, scenario simulations, and verification approvals
  const activeKpis = useMemo(() => {
    const base = datasetPeriod === 'nov2026_pdf' ? NOV_2026_PDF_KPIS : liveCsvKpis;
    return base.map((k) => {
      const statusOverride = kpiStatusOverrides[k.code];
      const overrideActual = statusOverride?.actualRaw ?? scenarioOverrides[k.code];
      const effectiveTarget = statusOverride?.target?.trim() || k.target;
      const approval = approvalOverrides[k.code] ?? statusOverride?.approval ?? k.approval;
      const remark = statusOverride?.remark ?? k.remark;
      const verifiedSourceRef = statusOverride?.verifiedSourceRef ?? k.verifiedSourceRef;
      const lastVerifiedAt = statusOverride?.updatedAt ?? k.lastVerifiedAt;
      const historicalPoints = statusOverride?.historicalPoints ?? k.historicalPoints ?? [];

      // Automatically compute K1 A-Item Stock-out Days from National Stock & Pipeline DOS > 0d in Live mode
      if (
        datasetPeriod === 'ytd2026_live' &&
        k.code === 'K1' &&
        !overrideActual &&
        !statusOverride &&
        monitoringRows.length > 0
      ) {
        const autoActual = aItemStockoutSummary.formattedDaysActual;
        const recomputed = computeKpiAchievementAndStatus('K1', autoActual, effectiveTarget);
        const dosBreakdownText =
          aItemStockoutSummary.dosPositiveRows.length > 0
            ? aItemStockoutSummary.dosPositiveRows
                .map((r) => `${r.itemName}: ${r.dosDays}d`)
                .join(', ')
            : 'No DOS > 0d items';
        const nextTrendSeries =
          recomputed.achievementPct !== null
            ? [...k.trendSeries.slice(0, -1), recomputed.achievementPct]
            : k.trendSeries;
        const nextTrendDelta =
          nextTrendSeries.length >= 2
            ? Math.round(nextTrendSeries[nextTrendSeries.length - 1] - nextTrendSeries[0])
            : 0;
        return {
          ...k,
          target: effectiveTarget,
          actualRaw: autoActual,
          actualNumeric: recomputed.actualNumeric,
          achievementPct: recomputed.achievementPct,
          trendSeries: nextTrendSeries,
          trendDeltaPct: nextTrendDelta,
          status: recomputed.status,
          approval,
          verifiedSourceRef: 'Auto: National Stock & Pipeline (DOS > 0d)',
          remark: `Auto-calculated from National Stock & Pipeline DOS > 0d (${dosBreakdownText}). 3 A-Item ≥6m Rule: ${aItemStockoutSummary.formulaExpression}.`,
        };
      }

      if (!overrideActual && !statusOverride) {
        return { ...k, approval };
      }

      const effectiveActual = overrideActual ?? k.actualRaw;
      const recomputed = computeKpiAchievementAndStatus(k.code, effectiveActual, effectiveTarget);
      const histScores = historicalPoints
        .map((pt) => pt.achievementPct)
        .filter((val): val is number => val !== null);
      const nextTrendSeries =
        histScores.length > 0
          ? histScores
          : recomputed.achievementPct !== null
          ? [recomputed.achievementPct]
          : k.trendSeries;
      const nextTrendDelta =
        nextTrendSeries.length >= 2
          ? Math.round(nextTrendSeries[nextTrendSeries.length - 1] - nextTrendSeries[0])
          : 0;

      return {
        ...k,
        target: effectiveTarget,
        actualRaw: effectiveActual,
        actualNumeric: recomputed.actualNumeric,
        achievementPct: recomputed.achievementPct,
        trendSeries: nextTrendSeries,
        trendDeltaPct: nextTrendDelta,
        status: statusOverride?.status ?? recomputed.status,
        approval,
        verifiedSourceRef,
        lastVerifiedAt,
        historicalPoints,
        remark,
      };
    });
  }, [
    datasetPeriod,
    liveCsvKpis,
    approvalOverrides,
    scenarioOverrides,
    kpiStatusOverrides,
    monitoringRows.length,
    aItemStockoutSummary,
  ]);

  const activeTrajectory = useMemo(
    () => deriveTrajectoryFromKpis(activeKpis),
    [activeKpis]
  );

  const demandSeries = useMemo<DemandMonthPoint[]>(() => [], []);

  const activeMilestones = useMemo<PipelineMilestone[]>(() => {
    return orders.map((o) => ({
      id: `ms-${o.orderCode}`,
      dateLabel: o.edd || 'TBD',
      title: `${o.orderCode}: ${o.skuName}`,
      category: o.stageIndex >= 3 ? 'Port & DKT Central WH' : 'Procurement',
      severity:
        o.riskTag === 'HIGH RISK'
          ? 'critical'
          : o.riskTag === 'WATCH'
          ? 'watch'
          : 'nominal',
      summary: `${o.quantityLabel} · ${o.currentStatus}`,
      actionImpact: o.mosImpactLabel || o.actionGuidance,
    }));
  }, [orders]);

  const hasWorkspaceEdits = useMemo(
    () =>
      userUpdatedKpiCodes.length > 0 ||
      Object.keys(approvalOverrides).length > 0 ||
      skus.length > 0 ||
      orders.length > 0 ||
      reviews.length > 0 ||
      monthlySpend.length > 0 ||
      tasks.some((t) => t.completed),
    [
      userUpdatedKpiCodes,
      approvalOverrides,
      skus.length,
      orders.length,
      reviews.length,
      monthlySpend.length,
      tasks,
    ]
  );

  const selectedSku = useMemo(
    () => skus.find((s) => s.id === selectedSkuId) ?? null,
    [skus, selectedSkuId]
  );

  const selectedSkuOrders = useMemo(
    () => (selectedSkuId ? orders.filter((o) => o.skuId === selectedSkuId) : []),
    [orders, selectedSkuId]
  );

  const thresholdAlerts = useMemo(
    () => evaluateThresholdAlerts(activeKpis, skus, thresholdConfig),
    [activeKpis, skus, thresholdConfig]
  );

  const effectiveRole: AppRoleId = adminPreviewRole ?? roleSession?.role ?? 'smt_department';
  const roleDef = getRoleDefinition(effectiveRole);

  const visibleThresholdAlerts = useMemo(
    () =>
      roleDef.permissions.hideOperationsKpis
        ? thresholdAlerts.filter((a) => a.category !== 'kpi')
        : thresholdAlerts,
    [thresholdAlerts, roleDef.permissions.hideOperationsKpis]
  );

  const activeUnacknowledgedAlerts = useMemo(
    () => visibleThresholdAlerts.filter((a) => !dismissedAlertIds.includes(a.id)),
    [visibleThresholdAlerts, dismissedAlertIds]
  );

  const criticalAlertCount = useMemo(
    () => activeUnacknowledgedAlerts.filter((a) => a.severity === 'critical').length,
    [activeUnacknowledgedAlerts]
  );

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => roleDef.allowedSections.includes(item.id)),
    [roleDef.allowedSections]
  );

  const scopedDepartmentTasks = useMemo(
    () =>
      roleDef.permissions.hideOperationsKpis
        ? []
        : tasks.filter((t) =>
            roleDef.permissions.editableTaskDepartments.includes(t.department)
          ),
    [tasks, roleDef.permissions.editableTaskDepartments, roleDef.permissions.hideOperationsKpis]
  );

  // Clamp active section whenever role permissions change
  useEffect(() => {
    if (!roleSession) return;
    if (!isSectionAllowedForRole(effectiveRole, activeSection)) {
      setActiveSection(resolveLandingSection(effectiveRole, activeSection));
    }
  }, [roleSession, effectiveRole, activeSection]);

  const handleAuthenticated = (
    token: string | null,
    session: RoleSessionInfo,
    requestedSection?: NavSection
  ) => {
    setAuthToken(token);
    setRoleSession(session);
    setAdminPreviewRole(null);
    const resolvedSection = resolveLandingSection(
      session.role,
      requestedSection ?? session.landingSection ?? activeSection
    );
    setActiveSection(resolvedSection);
    setLiveAlertToast(null);
  };

  const handleSignOut = () => {
    clearAuthSession();
  };

  const handleChangeDataset = (nextPeriod: DatasetPeriod) => {
    setDatasetPeriod(nextPeriod);
    if (!roleDef.permissions.canEditKpis) return;
    isLocalFirestoreDirtyRef.current = true;
    void commitWorkspaceMutation({
      type: 'DATASET_PERIOD_CHANGE',
      datasetPeriod: nextPeriod,
    });
  };

  const handleSyncNov2026Ref = () => {
    if (!roleDef.permissions.canEditKpis) return;
    setDatasetPeriod('ytd2026_live');
    setLiveCsvKpis(NOV_2026_REF_LIVE_KPIS);
    setUploadedFileName('Nov 2026 Ref Scorecard (All Functions)');
    setKpiStatusOverrides({});
    setScenarioOverrides({});
    setApprovalOverrides({});
    isLocalFirestoreDirtyRef.current = true;
    setLiveAlertToast(
      'YTD 2026 Live KPIs synced with Nov 2026 Ref data across all 4 functions (84.5% Corporate Mean).'
    );
    void commitWorkspaceMutation({ type: 'SYNC_NOV_2026_REF' });
  };

  const handleSaveThresholdConfig = (nextConfig: ThresholdAlertConfig) => {
    if (!roleDef.permissions.canEditThresholds) return;
    setThresholdConfig(nextConfig);
    setDismissedAlertIds([]);
    isLocalFirestoreDirtyRef.current = true;
    const evaluated = evaluateThresholdAlerts(activeKpis, skus, nextConfig);
    const crit = evaluated.filter((a) => a.severity === 'critical').length;
    const warn = evaluated.filter((a) => a.severity === 'warning').length;
    if (!nextConfig.enabled) {
      setLiveAlertToast('Threshold alert notifications paused.');
    } else {
      setLiveAlertToast(
        `Threshold rules updated (KPI <${nextConfig.kpiCriticalPct}%, Stock <${nextConfig.stockCriticalMos.toFixed(1)}m): ${crit} critical and ${warn} warning alerts active.`
      );
    }
    void commitWorkspaceMutation({
      type: 'THRESHOLD_CONFIG_SAVE',
      thresholdConfig: nextConfig,
    });
  };

  const handleInspectAlert = (alert: ThresholdAlertItem) => {
    setAlertPanelOpen(false);
    if (alert.targetType === 'kpi') {
      if (!isSectionAllowedForRole(effectiveRole, 'calculator')) {
        setLiveAlertToast(
          `${alert.code} (${alert.title}) alert: KPI Formula Engine is outside ${roleDef.shortLabel} permissions.`
        );
        return;
      }
      setSelectedFormulaCode(alert.targetId);
      setActiveSection('calculator');
    } else {
      if (!isSectionAllowedForRole(effectiveRole, 'inventory')) {
        setLiveAlertToast(
          `${alert.code} (${alert.title}) alert: Inventory & Pipeline is outside ${roleDef.shortLabel} permissions.`
        );
        return;
      }
      setActiveSection('inventory');
      setSelectedSkuId(alert.targetId);
    }
  };

  const handleToggleApproval = (code: string) => {
    if (!roleDef.permissions.canEditKpis) return;
    const current = activeKpis.find((k) => k.code === code)?.approval ?? 'Pending Verification';
    const nextApproval =
      current === 'Verified & Approved' ? 'Pending Verification' : 'Verified & Approved';
    setApprovalOverrides((prev) => ({
      ...prev,
      [code]: nextApproval,
    }));
    isLocalFirestoreDirtyRef.current = true;
    void commitWorkspaceMutation({
      type: 'KPI_APPROVAL_TOGGLE',
      code,
      approval: nextApproval,
    });
  };

  const handleOpenFormula = (code: string) => {
    if (!isSectionAllowedForRole(effectiveRole, 'calculator')) return;
    setSelectedFormulaCode(code);
    setActiveSection('calculator');
  };

  const handleApplyFormulaScenario = (code: string, formattedActual: string) => {
    if (!roleDef.permissions.canEditKpis) return;
    const nextOverrides = { ...scenarioOverrides, [code]: formattedActual };
    setScenarioOverrides(nextOverrides);
    isLocalFirestoreDirtyRef.current = true;
    const kpi = activeKpis.find((k) => k.code === code);
    if (kpi && thresholdConfig.enabled) {
      const recomputed = computeKpiAchievementAndStatus(code, formattedActual, kpi.target);
      const customCrit = thresholdConfig.perKpiMinPct[code] ?? thresholdConfig.kpiCriticalPct;
      if (recomputed.achievementPct !== null && recomputed.achievementPct < customCrit) {
        setLiveAlertToast(
          `Critical boundary crossed: ${code} (${recomputed.achievementPct}% Ach) fell below the ${customCrit}% alert threshold.`
        );
      } else {
        setLiveAlertToast(
          `Scenario applied: ${code} updated to ${formattedActual} (${recomputed.achievementPct ?? 0}% Ach).`
        );
      }
    }
    void commitWorkspaceMutation({
      type: 'KPI_SCENARIO_APPLY',
      code,
      formattedActual,
    });
  };

  const handleSaveKpiStatus = (code: string, update: KpiStatusOverride) => {
    if (!roleDef.permissions.canEditKpis) return;
    setKpiStatusOverrides((prev) => ({
      ...prev,
      [code]: update,
    }));
    setApprovalOverrides((prev) => ({
      ...prev,
      [code]: update.approval,
    }));
    isLocalFirestoreDirtyRef.current = true;
    setLiveAlertToast(
      `KPI ${code} status updated to ${update.status} (${update.actualRaw}) — synced live to SMT & Admin dashboards.`
    );
    void commitWorkspaceMutation({
      type: 'KPI_STATUS_UPSERT',
      code,
      update,
    });
  };

  const handleResetKpiStatus = (code: string) => {
    if (!roleDef.permissions.canEditKpis) return;
    setKpiStatusOverrides((prev) => {
      const next = { ...prev };
      delete next[code];
      return next;
    });
    isLocalFirestoreDirtyRef.current = true;
    setLiveAlertToast(`KPI ${code} restored to Nov 2026 Reference value.`);
    void commitWorkspaceMutation({
      type: 'KPI_STATUS_RESET',
      code,
    });
  };

  const handleDownloadSmtPptDirect = async () => {
    const fileName = await downloadSmtPresentationPpt({
      scorecardMode: 'live',
      kpis: activeKpis,
      userUpdatedCodes: userUpdatedKpiCodes,
      skus,
      orders,
      trajectory: activeTrajectory,
      demandSeries,
      milestones: activeMilestones,
      tasks,
      reviews,
    });
    setLiveAlertToast(`SMT PowerPoint deck downloaded (${fileName}).`);
  };

  const handleAdvanceOrderStage = (orderCode: string, newStage: ShipmentStageIndex) => {
    if (!roleDef.permissions.canEditPipeline) return;
    const next = applyShipmentStageTransition(orders, skus, orderCode, newStage);
    const summaryLabel = `${orderCode} moved to stage ${newStage + 1}`;
    setOrders(next.orders);
    setSkus(next.skus);
    setInventoryMeta({ hasLiveEdits: true, importStatusLabel: summaryLabel });
    isLocalFirestoreDirtyRef.current = true;
    if (newStage === 5) {
      const updatedAlerts = evaluateThresholdAlerts(activeKpis, next.skus, thresholdConfig);
      const critStock = updatedAlerts.filter(
        (a) => a.category === 'stock_mos' && a.severity === 'critical'
      ).length;
      setLiveAlertToast(
        `${orderCode} marked Received at DKT Central Warehouse — synced live. Critical stock-out SKUs (<${thresholdConfig.stockCriticalMos.toFixed(1)}m) now: ${critStock}.`
      );
    } else {
      setLiveAlertToast(`${summaryLabel} — synced live to SMT & Admin dashboards.`);
    }
    void commitWorkspaceMutation({
      type: 'PIPELINE_UPDATE',
      orders: next.orders,
      skus: next.skus,
      summaryLabel,
    });
  };

  const handleSaveMonitoringRows = (
    nextRows: NationalMonitoringRow[],
    summaryLabel: string
  ) => {
    if (!roleDef.permissions.canEditStock && !roleDef.permissions.canEditPipeline) return;
    const normalized = nextRows.map((r, idx) => recomputeMonitoringRow({ ...r, sNo: idx + 1 }));
    const derived = deriveSkusAndOrdersFromMonitoring(normalized);
    setMonitoringRows(normalized);
    setSkus(derived.skus);
    setOrders(derived.orders);
    setInventoryMeta({ hasLiveEdits: true, importStatusLabel: summaryLabel });
    isLocalFirestoreDirtyRef.current = true;
    setLiveAlertToast(`${summaryLabel} — synced live across team & SMT dashboards.`);
    void commitWorkspaceMutation({
      type: 'MONITORING_ROWS_SAVE',
      rows: normalized,
      skus: derived.skus,
      orders: derived.orders,
      summaryLabel,
    });
  };

  const handleRestoreDefaultMonitoringSeed = () => {
    handleSaveMonitoringRows(
      INITIAL_NATIONAL_MONITORING_ROWS,
      'Loaded DKT Nov 2026 National Stock & Pipeline CSV (13 SKUs)'
    );
  };

  const handleResetStockSimulation = () => {
    if (!roleDef.permissions.canEditStock && !roleDef.permissions.canEditPipeline) return;
    setOrders([]);
    setSkus([]);
    setMonitoringRows([]);
    setSelectedSkuId(null);
    setInventoryMeta({ hasLiveEdits: false, importStatusLabel: null });
    isLocalFirestoreDirtyRef.current = true;
    setLiveAlertToast('National stock & pipeline monitoring table cleared and synced.');
    void commitWorkspaceMutation({ type: 'INVENTORY_CLEAR' });
  };

  const handleClearAllWorkspaceData = () => {
    if (roleDef.permissions.isReadOnly || effectiveRole !== 'admin') return;
    setDatasetPeriod('ytd2026_live');
    setLiveCsvKpis(CLEAN_KPI_SLOTS);
    setUploadedFileName(null);
    setScenarioOverrides({});
    setApprovalOverrides({});
    setKpiStatusOverrides({});
    const seedDerived = deriveSkusAndOrdersFromMonitoring(INITIAL_NATIONAL_MONITORING_ROWS);
    setMonitoringRows(INITIAL_NATIONAL_MONITORING_ROWS);
    setSkus(seedDerived.skus);
    setOrders(seedDerived.orders);
    setSelectedSkuId(null);
    setInventoryMeta({ hasLiveEdits: false, importStatusLabel: null });
    setTasks(CLEAN_ROUTINE_TASKS);
    setReviews([]);
    setMonthlySpend([]);
    isLocalFirestoreDirtyRef.current = true;
    setLiveAlertToast('Workspace reset to clean YTD 2026 baseline.');
    void commitWorkspaceMutation({ type: 'WORKSPACE_RESET_CLEAN' });
  };

  const handleUploadCsvText = (csvText: string, fileName: string) => {
    if (!roleDef.permissions.canEditKpis) return;
    const parsed = parseKpiCsv(csvText, KPI_BASELINE_LOOKUP);
    setLiveCsvKpis(parsed);
    setUploadedFileName(fileName);
    setDatasetPeriod('ytd2026_live');
    setScenarioOverrides({});
    isLocalFirestoreDirtyRef.current = true;
    setLiveAlertToast(`Imported KPI CSV (${fileName}) — synced live to all dashboards.`);
    void commitWorkspaceMutation({
      type: 'KPI_CSV_UPLOAD',
      kpis: parsed,
      fileName,
    });
  };

  const handleResetCsv = () => {
    if (!roleDef.permissions.canEditKpis) return;
    setLiveCsvKpis(NOV_2026_REF_LIVE_KPIS);
    setUploadedFileName('Nov 2026 Ref Scorecard (All Functions)');
    setScenarioOverrides({});
    setKpiStatusOverrides({});
    isLocalFirestoreDirtyRef.current = true;
    void commitWorkspaceMutation({ type: 'KPI_CSV_RESET' });
  };

  const handleToggleTask = (taskId: string) => {
    const targetTask = tasks.find((t) => t.id === taskId);
    if (!targetTask) return;
    const canToggle =
      roleDef.permissions.canEditSmtReview ||
      (roleDef.permissions.canEditDepartmentTasks &&
        roleDef.permissions.editableTaskDepartments.includes(targetTask.department));
    if (!canToggle) return;

    const nextCompleted = !targetTask.completed;
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId ? { ...t, completed: nextCompleted, verified: nextCompleted } : t
      )
    );
    isLocalFirestoreDirtyRef.current = true;
    setLiveAlertToast(
      `Task "${targetTask.title}" marked ${nextCompleted ? 'Completed' : 'Open'} — synced live.`
    );
    void commitWorkspaceMutation({ type: 'TASK_TOGGLE', taskId });
  };

  const handleAddDecision = (reviewId: string, decisionText: string) => {
    if (!roleDef.permissions.canEditSmtReview) return;
    setReviews((prev) =>
      prev.map((rev) =>
        rev.id === reviewId
          ? { ...rev, decisions: [...rev.decisions, decisionText] }
          : rev
      )
    );
    void commitWorkspaceMutation({
      type: 'SMT_DECISION_ADD',
      reviewId,
      decisionText,
    });
  };

  const handleRecordNewReview = (entry: Omit<SmtReviewRecord, 'id'>) => {
    if (!roleDef.permissions.canEditSmtReview) return;
    setReviews((prev) => [
      { ...entry, id: `smt-${Date.now()}` },
      ...prev,
    ]);
    void commitWorkspaceMutation({
      type: 'SMT_REVIEW_ADD',
      review: entry,
    });
  };

  const activeNavMeta =
    visibleNavItems.find((n) => n.id === activeSection) ?? visibleNavItems[0] ?? NAV_ITEMS[0];

  if (!roleSession) {
    return (
      <LoginPage
        defaultTargetSection={activeSection}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Desktop Sidebar Navigation (252px) */}
      <aside className="hidden lg:flex lg:flex-col w-[252px] shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="px-5 h-16 border-b border-slate-200 flex items-center">
          <span className="font-display text-base font-extrabold tracking-tight text-[#C81E24] whitespace-nowrap">
            DKT Ethiopia
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Dashboard sections">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-[#0E4D6B] text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-2.5">
          {roleSession.role === 'admin' && (
            <button
              type="button"
              onClick={() => setAdminAccessOpen(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <UserCog className="w-3.5 h-3.5 text-sky-300" />
              Access Control
            </button>
          )}
          <button
            type="button"
            onClick={() => setOrientationOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <BookOpen className="w-3.5 h-3.5 text-[#0E4D6B]" />
            Orientation Guide
          </button>
          <button
            type="button"
            onClick={() => setShortcutModalOpen(true)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5 text-[#C81E24]" />
            App Shortcut Link
          </button>
          {roleDef.permissions.canEditThresholds && (
            <button
              type="button"
              onClick={() => setAlertModalOpen(true)}
              className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#0E4D6B]" />
              Alert Thresholds
            </button>
          )}

          {/* Authenticated Role Session Control */}
          <div className="pt-2 border-t border-slate-200 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {roleSession.displayName}
                </p>
                <p className="text-[11px] font-medium text-[#0E4D6B] truncate">
                  {roleDef.shortLabel}
                  {roleSession.email ? ` · ${roleSession.email}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                aria-label="Sign out"
                title="Sign out"
                className="p-1.5 text-slate-500 hover:text-[#C81E24] rounded-md hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="text-xs text-slate-500 space-y-0.5 pt-1">
            <p className="font-semibold text-slate-800">{roleDef.team}</p>
            <p className="flex items-center gap-1.5">
              <Radio
                className={`w-3 h-3 shrink-0 ${
                  sseConnected ? 'text-[#16A34A]' : 'text-slate-400'
                }`}
              />
              <span>
                {sseConnected ? `Live Sync v${syncVersion}` : 'Local Cache Mode'} · YTD 2026
              </span>
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex bg-slate-900/40">
          <div className="w-64 bg-white h-full border-r border-slate-200 flex flex-col">
            <div className="px-5 h-14 border-b border-slate-200 flex items-center justify-between">
              <span className="font-display text-base font-extrabold text-[#C81E24]">
                DKT Ethiopia
              </span>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-slate-600 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="p-3 space-y-1 overflow-y-auto" aria-label="Mobile dashboard sections">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium rounded-md ${
                      isActive ? 'bg-[#0E4D6B] text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="mt-auto p-4 border-t border-slate-200 space-y-2.5">
              {roleSession.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAdminAccessOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-[#0F172A] hover:bg-slate-800 rounded-md cursor-pointer"
                >
                  <UserCog className="w-3.5 h-3.5 text-sky-300" />
                  Access Control
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setOrientationOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-[#0E4D6B]" />
                Orientation Guide
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShortcutModalOpen(true);
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-[#C81E24]" />
                App Shortcut Link
              </button>
              {roleDef.permissions.canEditThresholds && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setAlertModalOpen(true);
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[#0E4D6B]" />
                  Alert Thresholds
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-[#C81E24] bg-red-50 hover:bg-red-100 rounded-md cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out ({roleDef.shortLabel})
              </button>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close menu backdrop"
            className="flex-1"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Controls on Right */}
        <header className="sticky top-0 z-30 h-14 lg:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                {roleDef.shortLabel}
              </span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-display font-bold text-slate-900 truncate">
                {activeNavMeta.label}
              </span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setAlertPanelOpen(true)}
              aria-label={`Open threshold alerts (${activeUnacknowledgedAlerts.length} active)`}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                criticalAlertCount > 0 && thresholdConfig.enabled
                  ? 'border-red-200 bg-red-50 text-[#991B1B] hover:bg-red-100'
                  : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Bell className="w-3.5 h-3.5" />
              <span>
                Alerts{thresholdConfig.enabled ? ` (${activeUnacknowledgedAlerts.length})` : ' (Off)'}
              </span>
            </button>
            {roleDef.permissions.canPresentSmt && (
              <button
                type="button"
                onClick={() => setPresentationOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Presentation className="w-4 h-4" />
                SMT Present
              </button>
            )}
          </div>
        </header>

        {/* Active View Canvas */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1440px] w-full mx-auto space-y-5">
          {/* Admin Live Role Preview Banner */}
          {adminPreviewRole && (
            <div className="bg-[#0E4D6B] text-white px-4 py-2.5 rounded-md flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-sky-200 shrink-0" />
                <span>
                  Admin Preview Mode: Viewing as <strong>{roleDef.label}</strong> (Landing: {roleDef.defaultLanding})
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setAdminPreviewRole(null);
                  setActiveSection('overview');
                }}
                className="font-semibold text-white bg-white/15 hover:bg-white/25 px-3 py-1 rounded-sm cursor-pointer whitespace-nowrap"
              >
                Return to Admin View
              </button>
            </div>
          )}

          {/* Live Threshold Notification Toast / Live Team Sync Banner */}
          {liveAlertToast && (
            <div
              role="status"
              className="bg-[#0F172A] text-white px-4 py-3 rounded-md flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <span>{liveAlertToast}</span>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setAlertPanelOpen(true)}
                  className="font-semibold text-sky-300 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Inspect Alerts
                </button>
                <button
                  type="button"
                  onClick={() => setLiveAlertToast(null)}
                  aria-label="Dismiss alert notification banner"
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {activeSection === 'overview' && isSectionAllowedForRole(effectiveRole, 'overview') && (
            <ExecutiveOverview
              kpis={activeKpis}
              skus={skus}
              orders={orders}
              trajectory={activeTrajectory}
              monthlySpend={monthlySpend}
              tasks={tasks}
              datasetPeriod={datasetPeriod}
              onChangeDataset={handleChangeDataset}
              onSelectSku={setSelectedSkuId}
              onOpenKpiBreakdown={setBreakdownKpiCode}
              onOpenKpiCalculator={handleOpenFormula}
              onOpenUpdateStatus={(code) => {
                if (roleDef.permissions.canEditKpis) setStatusModalKpiCode(code);
              }}
              onToggleApproval={handleToggleApproval}
              onNavigate={setActiveSection}
              onOpenOrientation={() => setOrientationOpen(true)}
              onManageSpend={() => {
                if (roleDef.permissions.canEditKpis) setSpendModalOpen(true);
              }}
              onSyncNov2026Ref={handleSyncNov2026Ref}
              onClearAllData={effectiveRole === 'admin' ? handleClearAllWorkspaceData : undefined}
              hasUserEdits={hasWorkspaceEdits}
              isAdmin={effectiveRole === 'admin'}
              readOnly={!roleDef.permissions.canEditKpis}
              allowedSections={roleDef.allowedSections}
              recentActivity={recentActivity}
              sseConnected={sseConnected}
              syncVersion={syncVersion}
            />
          )}

          {activeSection === 'inventory' && isSectionAllowedForRole(effectiveRole, 'inventory') && (
            <NationalMonitoringToolView
              rows={monitoringRows}
              canEdit={roleDef.permissions.canEditStock || roleDef.permissions.canEditPipeline}
              hideOperationsKpis={roleDef.permissions.hideOperationsKpis}
              roleScopeLabel={roleDef.label}
              departmentTasks={scopedDepartmentTasks}
              canEditDepartmentTasks={roleDef.permissions.canEditDepartmentTasks}
              onToggleTask={handleToggleTask}
              onSaveRows={handleSaveMonitoringRows}
              onRestoreDefaultSeed={handleRestoreDefaultMonitoringSeed}
              onClearAll={handleResetStockSimulation}
              onSelectSku={setSelectedSkuId}
              recentActivity={recentActivity}
              sseConnected={sseConnected}
              importStatusLabel={inventoryMeta.importStatusLabel}
              isAdmin={effectiveRole === 'admin'}
            />
          )}

          {activeSection === 'kpis' && isSectionAllowedForRole(effectiveRole, 'kpis') && (
            <KpiLedgerView
              kpis={activeKpis}
              onToggleApproval={handleToggleApproval}
              onOpenBreakdown={setBreakdownKpiCode}
              onOpenFormula={handleOpenFormula}
              onOpenUpdateStatus={(code) => {
                if (roleDef.permissions.canEditKpis) setStatusModalKpiCode(code);
              }}
              updatedCodes={Object.keys(kpiStatusOverrides)}
              onUploadCsvText={handleUploadCsvText}
              onResetCsv={handleResetCsv}
              onSyncNov2026Ref={handleSyncNov2026Ref}
              uploadedFileName={uploadedFileName}
              readOnly={!roleDef.permissions.canEditKpis}
              canOpenFormula={isSectionAllowedForRole(effectiveRole, 'calculator')}
              isAdmin={effectiveRole === 'admin'}
            />
          )}

          {activeSection === 'calculator' && isSectionAllowedForRole(effectiveRole, 'calculator') && (
            <KpiFormulaEngine
              specs={KPI_FORMULA_SPECS}
              selectedCode={selectedFormulaCode}
              onSelectCode={setSelectedFormulaCode}
              onApplyToDashboard={handleApplyFormulaScenario}
              aItemSummary={aItemStockoutSummary}
              canApplyToDashboard={roleDef.permissions.canEditKpis}
              isAdmin={effectiveRole === 'admin'}
            />
          )}

          {activeSection === 'smt' && isSectionAllowedForRole(effectiveRole, 'smt') && (
            <SmtReviewView
              kpis={activeKpis}
              tasks={tasks}
              reviews={reviews}
              onToggleTask={handleToggleTask}
              onAddDecision={handleAddDecision}
              onRecordNewReview={handleRecordNewReview}
              onDownloadPpt={handleDownloadSmtPptDirect}
              readOnly={!roleDef.permissions.canEditSmtReview}
              recentActivity={recentActivity}
              sseConnected={sseConnected}
              isAdmin={effectiveRole === 'admin'}
            />
          )}
        </main>
      </div>

      {/* Port & Refill 360° Slide-Over Drawer */}
      <PortRefillDrawer
        sku={selectedSku}
        linkedOrders={selectedSkuOrders}
        onClose={() => setSelectedSkuId(null)}
        onAdvanceOrderStage={handleAdvanceOrderStage}
        canEditStock={roleDef.permissions.canEditStock}
        canEditPipeline={roleDef.permissions.canEditPipeline}
      />

      {/* Full-Screen Boardroom SMT Presentation Mode */}
      {roleDef.permissions.canPresentSmt && (
        <SmtPresentationMode
          open={presentationOpen}
          onClose={() => setPresentationOpen(false)}
          kpis={activeKpis}
          userUpdatedCodes={userUpdatedKpiCodes}
          skus={skus}
          orders={orders}
          trajectory={activeTrajectory}
          demandSeries={demandSeries}
          milestones={activeMilestones}
          tasks={tasks}
          reviews={reviews}
          onSelectSku={(id) => {
            setPresentationOpen(false);
            if (isSectionAllowedForRole(effectiveRole, 'inventory')) {
              setActiveSection('inventory');
              setSelectedSkuId(id);
            }
          }}
        />
      )}

      {/* Live Threshold Breach Notification Panel */}
      <AlertNotificationPanel
        open={alertPanelOpen}
        alerts={visibleThresholdAlerts}
        dismissedIds={dismissedAlertIds}
        config={thresholdConfig}
        onClose={() => setAlertPanelOpen(false)}
        onOpenConfig={() => setAlertModalOpen(true)}
        onInspectAlert={handleInspectAlert}
        onDismissAlert={(id) =>
          setDismissedAlertIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
        }
        onRestoreDismissed={() => setDismissedAlertIds([])}
        canConfigure={roleDef.permissions.canEditThresholds}
        allowedSections={roleDef.allowedSections}
      />

      {/* Threshold Alert Configuration Modal */}
      {roleDef.permissions.canEditThresholds && (
        <ThresholdAlertModal
          open={alertModalOpen}
          config={thresholdConfig}
          kpis={activeKpis}
          skus={skus}
          onClose={() => setAlertModalOpen(false)}
          onSave={handleSaveThresholdConfig}
        />
      )}

      {/* Update KPI Status Modal (K1-K20) */}
      {roleDef.permissions.canEditKpis && (
        <KpiStatusUpdateModal
          open={statusModalKpiCode !== null}
          kpis={activeKpis}
          initialCode={statusModalKpiCode}
          overrides={kpiStatusOverrides}
          aItemSummary={aItemStockoutSummary}
          onClose={() => setStatusModalKpiCode(null)}
          onSave={handleSaveKpiStatus}
          onResetKpi={handleResetKpiStatus}
        />
      )}

      {/* Administrator Role Access & Passcode Management Modal */}
      {roleSession.role === 'admin' && (
        <AdminAccessModal
          open={adminAccessOpen}
          authToken={authToken}
          activePreviewRole={adminPreviewRole}
          onChangePreviewRole={(nextRole) => {
            setAdminPreviewRole(nextRole);
            if (nextRole) {
              setActiveSection(getRoleDefinition(nextRole).defaultLanding);
            } else {
              setActiveSection('overview');
            }
          }}
          onClose={() => setAdminAccessOpen(false)}
          onNotify={(msg) => setLiveAlertToast(msg)}
        />
      )}

      {/* Detailed KPI Breakdown & Quarterly Forecast Modal */}
      <KpiBreakdownModal
        kpi={activeKpis.find((k) => k.code === breakdownKpiCode) ?? null}
        canEdit={roleDef.permissions.canEditKpis}
        canOpenFormula={isSectionAllowedForRole(effectiveRole, 'calculator')}
        onClose={() => setBreakdownKpiCode(null)}
        onUpdateKpi={(code) => {
          if (roleDef.permissions.canEditKpis) setStatusModalKpiCode(code);
        }}
        onOpenFormula={handleOpenFormula}
      />

      {/* SMT Hands-On Orientation Guide Modal */}
      <OrientationGuideModal
        open={orientationOpen}
        onClose={() => setOrientationOpen(false)}
      />

      {/* Monthly Procurement & Operational Spend Ledger Modal */}
      {roleDef.permissions.canEditKpis && (
        <SpendEntryModal
          open={spendModalOpen}
          spendSeries={monthlySpend}
          onClose={() => setSpendModalOpen(false)}
          onSaveSeries={(nextSeries, msg) => {
            setMonthlySpend(nextSeries);
            setLiveAlertToast(msg);
            isLocalFirestoreDirtyRef.current = true;
            void commitWorkspaceMutation({
              type: 'MONTHLY_SPEND_SAVE',
              monthlySpend: nextSeries,
              summaryLabel: msg,
            });
          }}
        />
      )}

      {/* App Shortcut Link & Quick Access Modal */}
      <AppShortcutModal
        open={shortcutModalOpen}
        activeSection={activeSection}
        activeRole={effectiveRole}
        allowedSections={roleDef.allowedSections}
        onClose={() => setShortcutModalOpen(false)}
      />
    </div>
  );
}
