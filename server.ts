import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  INITIAL_NATIONAL_MONITORING_ROWS,
  deriveSkusAndOrdersFromMonitoring,
  recomputeMonitoringRow,
} from './src/utils/nationalMonitoring';
import type { NationalMonitoringRow } from './src/types/dashboard';

type AppRoleId =
  | 'admin'
  | 'inventory_fulfillment'
  | 'procurement'
  | 'regulatory_affairs'
  | 'kpi_lead'
  | 'smt_readonly'
  | 'smt_department';

type NavSection = 'overview' | 'inventory' | 'kpis' | 'calculator' | 'smt';

type DepartmentKey =
  | 'LOGISTICS & INVENTORY'
  | 'PROCUREMENT'
  | 'REGULATORY AFFAIRS'
  | 'MIS / IT';

interface PasswordRecord {
  salt: string;
  hashHex: string;
  isDefault: boolean;
}

interface RolePolicyEntry {
  requiresPasscode: boolean;
  passcodeRecord: PasswordRecord | null;
}

interface RegisteredUserRecord {
  id: string;
  username: string;
  displayName: string;
  department: string;
  role: Exclude<AppRoleId, 'admin'>;
  landingSection: NavSection;
  active: boolean;
  passwordRecord: PasswordRecord;
  createdAt: string;
  createdBy: string;
  lastLoginAt?: string;
}

interface TokenClaims {
  sub: string;
  username: string;
  displayName: string;
  department?: string;
  role: AppRoleId;
  landingSection?: NavSection;
  authProvider: 'credentials' | 'role_portal' | 'google';
  exp: number;
}

interface RoutineTaskRecord {
  id: string;
  title: string;
  department: DepartmentKey;
  owner: string;
  cadence: 'Daily' | 'Monthly';
  completed: boolean;
  verified: boolean;
  connectedKpis: string[];
}

interface WorkspaceActivityEntry {
  id: string;
  username: string;
  displayName: string;
  role: AppRoleId;
  action: string;
  timestamp: string;
}

interface SharedWorkspaceSnapshot {
  serverBootId?: string;
  version: number;
  datasetPeriod: 'ytd2026_live' | 'jan2027_csv' | 'nov2026_pdf';
  liveCsvKpis: unknown[] | null;
  uploadedFileName: string | null;
  approvalOverrides: Record<string, 'Verified & Approved' | 'Pending Verification'>;
  kpiStatusOverrides: Record<string, Record<string, unknown>>;
  scenarioOverrides: Record<string, string>;
  skus: unknown[];
  orders: unknown[];
  monitoringRows?: NationalMonitoringRow[];
  inventoryMeta: {
    hasLiveEdits: boolean;
    importStatusLabel: string | null;
  };
  tasks: RoutineTaskRecord[];
  reviews: Array<{
    id: string;
    period: string;
    chair: string;
    status: 'Action Required' | 'Approved' | 'In Review';
    summary: string;
    decisions: string[];
    recordedBy: string;
    recordedDate: string;
  }>;
  monthlySpend: unknown[];
  monthlyRiskOverrides?: Record<string, Record<string, unknown>>;
  thresholdConfig: {
    enabled: boolean;
    kpiCriticalPct: number;
    kpiWatchPct: number;
    stockCriticalMos: number;
    stockWatchMos: number;
    expiryAlertLimit?: number;
    notifyOnZeroBranchStockout?: boolean;
    perKpiMinPct: Record<string, number>;
  };
  lastUpdatedBy: WorkspaceActivityEntry | null;
  activityFeed: WorkspaceActivityEntry[];
}

const FIREBASE_PROJECT_ID = 'isentropic-wavelet-lds98';
const GOOGLE_SECURETOKEN_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } = {
  certs: {},
  expiresAt: 0,
};

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  if (Date.now() < cachedGoogleCerts.expiresAt && Object.keys(cachedGoogleCerts.certs).length > 0) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(GOOGLE_SECURETOKEN_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Unable to fetch Google token verification certificates.');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 300_000;
  cachedGoogleCerts = {
    certs,
    expiresAt: Date.now() + maxAgeMs,
  };
  return certs;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{
  sub: string;
  email: string;
  emailVerified: boolean;
  name?: string;
} | null> {
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  try {
    const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await getGooglePublicCerts();
    const pemCert = certs[header.kid];
    if (!pemCert) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signatureValid = verifier.verify(pemCert, Buffer.from(sigB64, 'base64url'));
    if (!signatureValid) return null;

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (typeof payload.sub !== 'string' || !payload.sub.trim()) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    return {
      sub: payload.sub,
      email: typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '',
      emailVerified: Boolean(payload.email_verified),
      name: typeof payload.name === 'string' ? payload.name.trim() : undefined,
    };
  } catch {
    return null;
  }
}

const ROLE_LANDING_MAP: Record<AppRoleId, NavSection> = {
  admin: 'overview',
  inventory_fulfillment: 'inventory',
  procurement: 'inventory',
  regulatory_affairs: 'inventory',
  kpi_lead: 'kpis',
  smt_readonly: 'overview',
  smt_department: 'inventory',
};

const ROLE_ALLOWED_SECTIONS: Record<AppRoleId, NavSection[]> = {
  admin: ['overview', 'inventory', 'kpis', 'calculator', 'smt'],
  inventory_fulfillment: ['inventory', 'kpis', 'calculator'],
  procurement: ['inventory', 'kpis', 'calculator'],
  regulatory_affairs: ['inventory', 'kpis', 'calculator'],
  kpi_lead: ['kpis', 'calculator', 'overview'],
  smt_readonly: ['overview', 'inventory', 'kpis', 'smt'],
  smt_department: ['inventory'],
};

const ROLE_DISPLAY_NAMES: Record<AppRoleId, string> = {
  admin: 'System Administrator',
  inventory_fulfillment: 'Inventory & Fulfillment (Ops Role)',
  procurement: 'Procurement Team (Ops Role)',
  regulatory_affairs: 'Regulatory Affairs (Ops Role)',
  kpi_lead: 'KPI & Function Manager',
  smt_readonly: 'SMT Executive Reviewer (CD & DCD)',
  smt_department: 'Department SMT (Stock & Pipeline)',
};

function resolveRoleLandingSection(role: AppRoleId, requested?: NavSection): NavSection {
  const allowed = ROLE_ALLOWED_SECTIONS[role];
  if (requested && allowed.includes(requested)) {
    return requested;
  }
  return ROLE_LANDING_MAP[role];
}

const SEED_ROUTINE_TASKS: RoutineTaskRecord[] = [
  {
    id: 'rt-m1',
    title: 'National & 8-Region Stock Status Reconciliation',
    department: 'LOGISTICS & INVENTORY',
    owner: 'Assefa Hagose',
    cadence: 'Monthly',
    completed: true,
    verified: true,
    connectedKpis: ['K1', 'K2', 'K11'],
  },
  {
    id: 'rt-m2',
    title: 'Fleet OTD & FEFO Expiry Alert Audit (21 Alerts)',
    department: 'LOGISTICS & INVENTORY',
    owner: 'Assefa Hagose',
    cadence: 'Monthly',
    completed: true,
    verified: true,
    connectedKpis: ['K3', 'K12'],
  },
  {
    id: 'rt-m3',
    title: 'Djibouti–DKT Central WH Port Pipeline & LC Status Pack',
    department: 'PROCUREMENT',
    owner: 'Bemnet Abebe',
    cadence: 'Monthly',
    completed: true,
    verified: true,
    connectedKpis: ['K4', 'K5', 'K13', 'K15'],
  },
  {
    id: 'rt-m4',
    title: 'SAP B1 Uptime & POS Sync Reconciliation Log',
    department: 'MIS / IT',
    owner: 'Ahmed Seid',
    cadence: 'Monthly',
    completed: true,
    verified: true,
    connectedKpis: ['K9', 'K10', 'K18', 'K19'],
  },
  {
    id: 'rt-d1',
    title: 'DKT Central Warehouse Gate Receipt & GRN Posting',
    department: 'LOGISTICS & INVENTORY',
    owner: 'Assefa Hagose',
    cadence: 'Daily',
    completed: true,
    verified: true,
    connectedKpis: ['K1', 'K11'],
  },
  {
    id: 'rt-d2',
    title: 'Dire Dawa & Bahir Dar Zero-Stock Dispatch Follow-up',
    department: 'LOGISTICS & INVENTORY',
    owner: 'Assefa Hagose',
    cadence: 'Daily',
    completed: true,
    verified: true,
    connectedKpis: ['K1', 'K3'],
  },
  {
    id: 'rt-d3',
    title: 'Djibouti Customs Broker Clearance Check (ORD-03/04)',
    department: 'PROCUREMENT',
    owner: 'Bemnet Abebe',
    cadence: 'Daily',
    completed: true,
    verified: true,
    connectedKpis: ['K4'],
  },
  {
    id: 'rt-d4',
    title: 'SAP B1 Server Health & Daily POS Batch Sync',
    department: 'MIS / IT',
    owner: 'Ahmed Seid',
    cadence: 'Daily',
    completed: true,
    verified: true,
    connectedKpis: ['K9', 'K10'],
  },
  {
    id: 'rt-d5',
    title: 'MVA Flagged Batch Expiry FEFO Pull List',
    department: 'LOGISTICS & INVENTORY',
    owner: 'Assefa Hagose',
    cadence: 'Daily',
    completed: false,
    verified: false,
    connectedKpis: ['K12'],
  },
  {
    id: 'rt-d6',
    title: 'SAFE-T-KIT Branch Allocation Plan (Batch #SK-2409)',
    department: 'LOGISTICS & INVENTORY',
    owner: 'Assefa Hagose',
    cadence: 'Daily',
    completed: false,
    verified: false,
    connectedKpis: ['K1', 'K3'],
  },
  {
    id: 'rt-d7',
    title: 'Finance LC Confirmation for ORD-08 (S-Kit & Condom)',
    department: 'PROCUREMENT',
    owner: 'Bemnet Abebe',
    cadence: 'Daily',
    completed: false,
    verified: false,
    connectedKpis: ['K4', 'K5'],
  },
  {
    id: 'rt-d8',
    title: 'Supplier Performance Scorecard Compilation (K14)',
    department: 'PROCUREMENT',
    owner: 'Bemnet Abebe',
    cadence: 'Daily',
    completed: false,
    verified: false,
    connectedKpis: ['K14'],
  },
  {
    id: 'rt-d9',
    title: 'EFDA Product Registration Dossier Follow-up (K6)',
    department: 'REGULATORY AFFAIRS',
    owner: 'Mintesinote Nida',
    cadence: 'Daily',
    completed: false,
    verified: false,
    connectedKpis: ['K6'],
  },
  {
    id: 'rt-d10',
    title: 'Marketing Clearance SLA Escalation Log (K8)',
    department: 'REGULATORY AFFAIRS',
    owner: 'Mintesinote Nida',
    cadence: 'Daily',
    completed: false,
    verified: false,
    connectedKpis: ['K8'],
  },
  {
    id: 'rt-d11',
    title: 'GDP / CAPA Closure Evidence Collection (K7/K17)',
    department: 'REGULATORY AFFAIRS',
    owner: 'Mintesinote Nida',
    cadence: 'Daily',
    completed: false,
    verified: false,
    connectedKpis: ['K7', 'K17'],
  },
  {
    id: 'rt-d12',
    title: 'Import Permit Timeliness Tracker Update (K16)',
    department: 'REGULATORY AFFAIRS',
    owner: 'Mintesinote Nida',
    cadence: 'Daily',
    completed: false,
    verified: false,
    connectedKpis: ['K16'],
  },
  {
    id: 'rt-d13',
    title: 'User Access Compliance & Role Audit Review (K20)',
    department: 'MIS / IT',
    owner: 'Ahmed Seid',
    cadence: 'Daily',
    completed: false,
    verified: false,
    connectedKpis: ['K20'],
  },
];

const SERVER_BOOT_ID = crypto.randomBytes(8).toString('hex');

function createDefaultSharedWorkspace(): SharedWorkspaceSnapshot {
  const initialMonitoringRows = INITIAL_NATIONAL_MONITORING_ROWS.map((r) =>
    recomputeMonitoringRow(r)
  );
  const derived = deriveSkusAndOrdersFromMonitoring(initialMonitoringRows);
  return {
    serverBootId: SERVER_BOOT_ID,
    version: 1,
    datasetPeriod: 'ytd2026_live',
    liveCsvKpis: null,
    uploadedFileName: null,
    approvalOverrides: {},
    kpiStatusOverrides: {},
    scenarioOverrides: {},
    skus: derived.skus,
    orders: derived.orders,
    monitoringRows: initialMonitoringRows,
    inventoryMeta: {
      hasLiveEdits: false,
      importStatusLabel: null,
    },
    tasks: SEED_ROUTINE_TASKS.map((t) => ({ ...t })),
    reviews: [],
    monthlySpend: [],
    monthlyRiskOverrides: {},
    thresholdConfig: {
      enabled: true,
      kpiCriticalPct: 80,
      kpiWatchPct: 90,
      stockCriticalMos: 2.0,
      stockWatchMos: 5.0,
      expiryAlertLimit: 15,
      notifyOnZeroBranchStockout: true,
      perKpiMinPct: {},
    },
    lastUpdatedBy: null,
    activityFeed: [],
  };
}

const WORKSPACE_FILE_PATH = path.resolve(process.cwd(), 'data/shared-workspace.json');

function loadSharedWorkspaceFromDisk(): SharedWorkspaceSnapshot {
  try {
    if (fs.existsSync(WORKSPACE_FILE_PATH)) {
      const raw = fs.readFileSync(WORKSPACE_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<SharedWorkspaceSnapshot>;
      const fallback = createDefaultSharedWorkspace();
      const hasMonitoringRows =
        Array.isArray(parsed.monitoringRows) && parsed.monitoringRows.length > 0;
      const monitoringRows = hasMonitoringRows
        ? parsed.monitoringRows!.map((r) => recomputeMonitoringRow(r))
        : fallback.monitoringRows!;
      const derivedFromSeed = !hasMonitoringRows
        ? deriveSkusAndOrdersFromMonitoring(monitoringRows)
        : null;
      return {
        ...fallback,
        ...parsed,
        serverBootId: SERVER_BOOT_ID,
        version: typeof parsed.version === 'number' && parsed.version >= 1 ? parsed.version : 1,
        tasks: Array.isArray(parsed.tasks) && parsed.tasks.length > 0 ? parsed.tasks : fallback.tasks,
        skus:
          Array.isArray(parsed.skus) && parsed.skus.length > 0
            ? parsed.skus
            : derivedFromSeed?.skus ?? [],
        orders:
          Array.isArray(parsed.orders) && parsed.orders.length > 0
            ? parsed.orders
            : derivedFromSeed?.orders ?? [],
        monitoringRows,
        reviews: Array.isArray(parsed.reviews) ? parsed.reviews : [],
        monthlySpend: Array.isArray(parsed.monthlySpend) ? parsed.monthlySpend : [],
        monthlyRiskOverrides:
          parsed.monthlyRiskOverrides && typeof parsed.monthlyRiskOverrides === 'object'
            ? parsed.monthlyRiskOverrides
            : {},
        activityFeed: Array.isArray(parsed.activityFeed) ? parsed.activityFeed.slice(0, 25) : [],
        approvalOverrides:
          parsed.approvalOverrides && typeof parsed.approvalOverrides === 'object'
            ? parsed.approvalOverrides
            : {},
        kpiStatusOverrides:
          parsed.kpiStatusOverrides && typeof parsed.kpiStatusOverrides === 'object'
            ? parsed.kpiStatusOverrides
            : {},
        scenarioOverrides:
          parsed.scenarioOverrides && typeof parsed.scenarioOverrides === 'object'
            ? parsed.scenarioOverrides
            : {},
        thresholdConfig:
          parsed.thresholdConfig && typeof parsed.thresholdConfig === 'object'
            ? { ...fallback.thresholdConfig, ...parsed.thresholdConfig }
            : fallback.thresholdConfig,
        inventoryMeta:
          parsed.inventoryMeta && typeof parsed.inventoryMeta === 'object'
            ? parsed.inventoryMeta
            : fallback.inventoryMeta,
      };
    }
  } catch (err) {
    console.error('Failed to read shared-workspace.json, initializing fresh state:', err);
  }
  return createDefaultSharedWorkspace();
}

function saveSharedWorkspaceToDisk(snapshot: SharedWorkspaceSnapshot): void {
  try {
    const dir = path.dirname(WORKSPACE_FILE_PATH);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${WORKSPACE_FILE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(snapshot, null, 2), 'utf-8');
    fs.renameSync(tmpPath, WORKSPACE_FILE_PATH);
  } catch (err) {
    console.error('Failed to persist shared-workspace.json:', err);
  }
}

let sharedWorkspace: SharedWorkspaceSnapshot = loadSharedWorkspaceFromDisk();
const sseClients = new Set<Response>();

function broadcastWorkspaceEvent(
  eventName: 'snapshot' | 'workspace_update',
  snapshot: SharedWorkspaceSnapshot
) {
  const stampedSnapshot: SharedWorkspaceSnapshot = {
    ...snapshot,
    serverBootId: SERVER_BOOT_ID,
  };
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(stampedSnapshot)}\n\n`;
  for (const client of sseClients) {
    if (!client.writableEnded) {
      client.write(payload);
    }
  }
}

interface SmtRosterMember {
  id: string;
  name: string;
  title: string;
  username: string;
  email: string;
  assignedRole: Exclude<AppRoleId, 'admin'>;
  priority: 'Immediate' | 'Standard Rollout';
  accessGranted: boolean;
  orientationStatus: 'Completed' | 'Scheduled' | 'Not Started';
  notes: string;
}

const smtRoster: SmtRosterMember[] = [
  {
    id: 'smt-aditya',
    name: 'Aditya',
    title: 'Priority SMT Executive',
    username: 'aditya',
    email: '',
    assignedRole: 'smt_readonly',
    priority: 'Immediate',
    accessGranted: true,
    orientationStatus: 'Scheduled',
    notes: 'Priority access granted immediately ahead of full SMT rollout.',
  },
  {
    id: 'smt-joe',
    name: 'Joe',
    title: 'Priority SMT Executive',
    username: 'joe',
    email: '',
    assignedRole: 'smt_readonly',
    priority: 'Immediate',
    accessGranted: true,
    orientationStatus: 'Scheduled',
    notes: 'Priority access granted immediately ahead of full SMT rollout.',
  },
  {
    id: 'smt-cd',
    name: 'Country Director (CD)',
    title: 'Country Director',
    username: 'cd',
    email: '',
    assignedRole: 'smt_readonly',
    priority: 'Standard Rollout',
    accessGranted: false,
    orientationStatus: 'Not Started',
    notes: 'Executive SMT read-only review + boardroom scorecard access.',
  },
  {
    id: 'smt-dcd',
    name: 'Deputy Country Director (DCD)',
    title: 'Deputy Country Director',
    username: 'dcd',
    email: '',
    assignedRole: 'smt_readonly',
    priority: 'Standard Rollout',
    accessGranted: false,
    orientationStatus: 'Not Started',
    notes: 'Executive SMT read-only review + boardroom scorecard access.',
  },
  {
    id: 'smt-ops',
    name: 'Head of Operations (Assaye)',
    title: 'Head of Operations (Assaye)',
    username: 'ops',
    email: '',
    assignedRole: 'kpi_lead',
    priority: 'Standard Rollout',
    accessGranted: false,
    orientationStatus: 'Not Started',
    notes: 'Validates YTD 2026 operational KPIs and source verifications within 48h.',
  },
  {
    id: 'smt-sales',
    name: 'Head of Sales',
    title: 'Head of Sales',
    username: 'sales',
    email: '',
    assignedRole: 'smt_department',
    priority: 'Standard Rollout',
    accessGranted: true,
    orientationStatus: 'Not Started',
    notes: 'Department SMT: Weekly Stock Status and Pipeline Shipment Status only.',
  },
  {
    id: 'smt-marketing',
    name: 'Head of Marketing',
    title: 'Head of Marketing',
    username: 'marketing',
    email: '',
    assignedRole: 'smt_department',
    priority: 'Standard Rollout',
    accessGranted: true,
    orientationStatus: 'Not Started',
    notes: 'Department SMT: Weekly Stock Status and Pipeline Shipment Status only.',
  },
  {
    id: 'smt-programs',
    name: 'Head of Programs',
    title: 'Head of Programs',
    username: 'programs',
    email: '',
    assignedRole: 'smt_department',
    priority: 'Standard Rollout',
    accessGranted: true,
    orientationStatus: 'Not Started',
    notes: 'Department SMT: Weekly Stock Status and Pipeline Shipment Status only.',
  },
];

function hashSecret(secret: string): PasswordRecord {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64);
  return {
    salt,
    hashHex: derived.toString('hex'),
    isDefault: false,
  };
}

function verifySecret(secret: string, record: PasswordRecord): boolean {
  const candidate = crypto.scryptSync(secret, record.salt, 64);
  const stored = Buffer.from(record.hashHex, 'hex');
  if (candidate.length !== stored.length) return false;
  return crypto.timingSafeEqual(candidate, stored);
}

const SESSION_SIGNING_KEY =
  process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

const ENV_ADMIN_PASSCODE = process.env.ADMIN_PASSCODE?.trim() || '';
const INITIAL_ADMIN_BOOTSTRAP = ENV_ADMIN_PASSCODE || 'admin';

let adminPasswordRecord: PasswordRecord = {
  ...hashSecret(INITIAL_ADMIN_BOOTSTRAP),
  isDefault: !ENV_ADMIN_PASSCODE,
};

const rolePolicies: Record<Exclude<AppRoleId, 'admin'>, RolePolicyEntry> = {
  inventory_fulfillment: { requiresPasscode: false, passcodeRecord: null },
  procurement: { requiresPasscode: false, passcodeRecord: null },
  regulatory_affairs: { requiresPasscode: false, passcodeRecord: null },
  kpi_lead: { requiresPasscode: false, passcodeRecord: null },
  smt_readonly: { requiresPasscode: false, passcodeRecord: null },
  smt_department: { requiresPasscode: false, passcodeRecord: null },
};

const REGISTERED_USERS_FILE_PATH = path.resolve(process.cwd(), 'data/registered-users.json');

function createSeedRegisteredUsers(): RegisteredUserRecord[] {
  const now = new Date().toISOString();
  const seeds: Array<{
    id: string;
    username: string;
    displayName: string;
    department: string;
    role: Exclude<AppRoleId, 'admin'>;
    landingSection: NavSection;
  }> = [
    {
      id: 'usr-inventory',
      username: 'inventory',
      displayName: 'Assefa Hagose (Inventory & Fulfillment)',
      department: 'Inventory & Fulfillment',
      role: 'inventory_fulfillment',
      landingSection: 'inventory',
    },
    {
      id: 'usr-procurement',
      username: 'procurement',
      displayName: 'Bemnet Abebe (Procurement)',
      department: 'Procurement',
      role: 'procurement',
      landingSection: 'inventory',
    },
    {
      id: 'usr-regulatory',
      username: 'regulatory',
      displayName: 'Mintesinote Nida (Regulatory Affairs)',
      department: 'Regulatory Affairs',
      role: 'regulatory_affairs',
      landingSection: 'inventory',
    },
    {
      id: 'usr-ops',
      username: 'ops',
      displayName: 'Head of Operations (Assaye)',
      department: 'Operations / MIS KPI Manager',
      role: 'kpi_lead',
      landingSection: 'kpis',
    },
    {
      id: 'usr-cd',
      username: 'cd',
      displayName: 'Country Director (CD)',
      department: 'Country Director (CD)',
      role: 'smt_readonly',
      landingSection: 'overview',
    },
    {
      id: 'usr-dcd',
      username: 'dcd',
      displayName: 'Deputy Country Director (DCD)',
      department: 'Deputy Country Director (DCD)',
      role: 'smt_readonly',
      landingSection: 'overview',
    },
    {
      id: 'usr-aditya',
      username: 'aditya',
      displayName: 'Aditya (SMT Executive)',
      department: 'Senior Management Team',
      role: 'smt_readonly',
      landingSection: 'overview',
    },
    {
      id: 'usr-joe',
      username: 'joe',
      displayName: 'Joe (SMT Executive)',
      department: 'Senior Management Team',
      role: 'smt_readonly',
      landingSection: 'overview',
    },
    {
      id: 'usr-sales',
      username: 'sales',
      displayName: 'Head of Sales',
      department: 'Sales (Department SMT)',
      role: 'smt_department',
      landingSection: 'inventory',
    },
    {
      id: 'usr-program',
      username: 'program',
      displayName: 'Head of Programs',
      department: 'Program (Department SMT)',
      role: 'smt_department',
      landingSection: 'inventory',
    },
    {
      id: 'usr-marketing',
      username: 'marketing',
      displayName: 'Head of Marketing',
      department: 'Marketing (Department SMT)',
      role: 'smt_department',
      landingSection: 'inventory',
    },
  ];

  const defaultSeedSecret = process.env.DEFAULT_TEAM_SEED_PASSCODE?.trim();
  return seeds.map((s) => ({
    ...s,
    active: true,
    passwordRecord: {
      ...hashSecret(defaultSeedSecret || s.username),
      isDefault: true,
    },
    createdAt: now,
    createdBy: 'admin',
  }));
}

function loadRegisteredUsersFromDisk(): RegisteredUserRecord[] {
  try {
    if (fs.existsSync(REGISTERED_USERS_FILE_PATH)) {
      const raw = fs.readFileSync(REGISTERED_USERS_FILE_PATH, 'utf-8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter(
          (u): u is RegisteredUserRecord =>
            Boolean(
              u &&
                typeof u.username === 'string' &&
                u.passwordRecord?.hashHex &&
                u.username.toLowerCase() !== 'hcm' &&
                u.id !== 'usr-hcm'
            )
        );
      }
    }
  } catch (err) {
    console.error('Failed to read registered-users.json, seeding defaults:', err);
  }
  const seeded = createSeedRegisteredUsers();
  saveRegisteredUsersToDisk(seeded);
  return seeded;
}

function saveRegisteredUsersToDisk(users: RegisteredUserRecord[]): void {
  try {
    const dir = path.dirname(REGISTERED_USERS_FILE_PATH);
    fs.mkdirSync(dir, { recursive: true });
    const tmpPath = `${REGISTERED_USERS_FILE_PATH}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(users, null, 2), 'utf-8');
    fs.renameSync(tmpPath, REGISTERED_USERS_FILE_PATH);
  } catch (err) {
    console.error('Failed to persist registered-users.json:', err);
  }
}

function sanitizeUserForClient(u: RegisteredUserRecord) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    department: u.department,
    role: u.role,
    landingSection: resolveRoleLandingSection(u.role, u.landingSection),
    active: u.active,
    createdAt: u.createdAt,
    createdBy: u.createdBy,
    lastLoginAt: u.lastLoginAt,
  };
}

let registeredUsers: RegisteredUserRecord[] = loadRegisteredUsersFromDisk();

const emailRoleDirectory: Record<string, AppRoleId> = {
  'ahmedseid436@gmail.com': 'admin',
};

function signBearerToken(claims: Omit<TokenClaims, 'exp'>): string {
  const payload: TokenClaims = {
    ...claims,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyBearerToken(token: string): TokenClaims | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf-8')
    ) as TokenClaims;
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    if (!parsed.role || !(parsed.role in ROLE_LANDING_MAP)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractBearerClaims(req: Request): TokenClaims | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return verifyBearerToken(token);
  }
  return null;
}

function requireAuth(req: Request, res: Response, next: NextFunction) {
  const claims = extractBearerClaims(req);
  if (!claims) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  (req as Request & { userClaims?: TokenClaims }).userClaims = claims;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const claims = extractBearerClaims(req);
  if (!claims) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (claims.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  (req as Request & { userClaims?: TokenClaims }).userClaims = claims;
  next();
}

function isTeamRole(role: unknown): role is Exclude<AppRoleId, 'admin'> {
  return (
    role === 'inventory_fulfillment' ||
    role === 'procurement' ||
    role === 'regulatory_affairs' ||
    role === 'kpi_lead' ||
    role === 'smt_readonly' ||
    role === 'smt_department'
  );
}

function isAnyRole(role: unknown): role is AppRoleId {
  return role === 'admin' || isTeamRole(role);
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, status: 'ready' });
  });

  app.get('/api/auth/public-config', (_req, res) => {
    res.json({
      registrationMode: 'admin_only',
      rolePasscodeRequired: {
        inventory_fulfillment: rolePolicies.inventory_fulfillment.requiresPasscode,
        procurement: rolePolicies.procurement.requiresPasscode,
        regulatory_affairs: rolePolicies.regulatory_affairs.requiresPasscode,
        kpi_lead: rolePolicies.kpi_lead.requiresPasscode,
        smt_readonly: rolePolicies.smt_readonly.requiresPasscode,
        smt_department: rolePolicies.smt_department.requiresPasscode,
      },
    });
  });

  app.get('/api/auth/google-role', (req, res) => {
    const emailRaw = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
    const assignedRole = emailRaw && emailRaw in emailRoleDirectory ? emailRoleDirectory[emailRaw] : null;
    res.json({ assignedRole });
  });

  app.post('/api/auth/firebase-session', async (req, res) => {
    const idToken = typeof req.body?.idToken === 'string' ? req.body.idToken.trim() : '';
    const requestedRole = req.body?.requestedRole;
    if (!idToken) {
      res.status(400).json({ error: 'Firebase ID token is required.' });
      return;
    }

    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified || !verified.emailVerified) {
      res.status(401).json({ error: 'Verified account required.' });
      return;
    }

    const email = verified.email;
    let resolvedRole: AppRoleId = 'smt_department';
    if (email && email in emailRoleDirectory) {
      resolvedRole = emailRoleDirectory[email];
    } else if (email) {
      const rosterMatch = smtRoster.find(
        (m) => m.email.toLowerCase() === email && m.accessGranted
      );
      if (rosterMatch) {
        resolvedRole = rosterMatch.assignedRole;
      } else if (isTeamRole(requestedRole)) {
        resolvedRole = requestedRole;
      }
    }

    const displayName = verified.name || ROLE_DISPLAY_NAMES[resolvedRole];
    const token = signBearerToken({
      sub: verified.sub,
      username: email || verified.sub,
      displayName,
      role: resolvedRole,
      landingSection: ROLE_LANDING_MAP[resolvedRole],
      authProvider: 'google',
    });

    res.json({
      token,
      session: {
        username: email || verified.sub,
        displayName,
        role: resolvedRole,
        authProvider: 'google',
        email,
        landingSection: ROLE_LANDING_MAP[resolvedRole],
      },
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const username =
      typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    if (username === 'admin') {
      if (!verifySecret(password, adminPasswordRecord)) {
        res.status(401).json({ error: 'Invalid administrator credentials.' });
        return;
      }
      const token = signBearerToken({
        sub: 'admin',
        username: 'admin',
        displayName: ROLE_DISPLAY_NAMES.admin,
        department: 'Operations System Control',
        role: 'admin',
        landingSection: 'overview',
        authProvider: 'credentials',
      });
      res.json({
        token,
        session: {
          username: 'admin',
          displayName: ROLE_DISPLAY_NAMES.admin,
          department: 'Operations System Control',
          role: 'admin',
          authProvider: 'credentials',
          landingSection: 'overview',
          requiresPasswordUpdate: adminPasswordRecord.isDefault,
        },
      });
      return;
    }

    const registeredMatch = registeredUsers.find(
      (u) => u.username.toLowerCase() === username
    );
    if (registeredMatch) {
      if (!registeredMatch.active) {
        res.status(403).json({
          error: 'This user account is inactive. Contact the System Administrator.',
        });
        return;
      }
      if (!verifySecret(password, registeredMatch.passwordRecord)) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      registeredMatch.lastLoginAt = new Date().toISOString();
      saveRegisteredUsersToDisk(registeredUsers);

      const targetSection = resolveRoleLandingSection(
        registeredMatch.role,
        registeredMatch.landingSection
      );
      const token = signBearerToken({
        sub: registeredMatch.id,
        username: registeredMatch.username,
        displayName: registeredMatch.displayName,
        department: registeredMatch.department,
        role: registeredMatch.role,
        landingSection: targetSection,
        authProvider: 'credentials',
      });

      res.json({
        token,
        session: {
          username: registeredMatch.username,
          displayName: registeredMatch.displayName,
          department: registeredMatch.department,
          role: registeredMatch.role,
          authProvider: 'credentials',
          landingSection: targetSection,
        },
      });
      return;
    }

    res.status(401).json({
      error: 'Account not registered or invalid password. Ask the Administrator to register your username.',
    });
  });

  app.post('/api/auth/role-session', (req, res) => {
    const role = req.body?.role;
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

    if (!isTeamRole(role)) {
      res.status(400).json({ error: 'Administrator login requires username and password.' });
      return;
    }

    const policy = rolePolicies[role];
    if (policy.requiresPasscode) {
      if (!policy.passcodeRecord || !passcode || !verifySecret(passcode, policy.passcodeRecord)) {
        res.status(401).json({ error: 'Valid team passcode is required for this role.' });
        return;
      }
    }

    const token = signBearerToken({
      sub: role,
      username: role,
      displayName: ROLE_DISPLAY_NAMES[role],
      role,
      landingSection: ROLE_LANDING_MAP[role],
      authProvider: 'role_portal',
    });

    res.json({
      token,
      session: {
        username: role,
        displayName: ROLE_DISPLAY_NAMES[role],
        role,
        authProvider: 'role_portal',
        landingSection: ROLE_LANDING_MAP[role],
      },
    });
  });

  app.get('/api/auth/session', (req, res) => {
    const claims = extractBearerClaims(req);
    if (!claims) {
      res.status(401).json({ error: 'Session expired or invalid.' });
      return;
    }
    res.json({
      session: {
        username: claims.username,
        displayName: claims.displayName,
        department: claims.department,
        role: claims.role,
        authProvider: claims.authProvider,
        landingSection: resolveRoleLandingSection(claims.role, claims.landingSection),
        requiresPasswordUpdate:
          claims.role === 'admin' ? adminPasswordRecord.isDefault : false,
      },
    });
  });

  // Shared real-time workspace state & Server-Sent Events (SSE) stream
  app.get('/api/workspace/state', requireAuth, (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    const sinceVersionRaw =
      typeof req.query.sinceVersion === 'string' ? Number(req.query.sinceVersion) : NaN;
    const clientBootId = typeof req.query.bootId === 'string' ? req.query.bootId : '';
    if (
      Number.isFinite(sinceVersionRaw) &&
      sinceVersionRaw === sharedWorkspace.version &&
      clientBootId === SERVER_BOOT_ID
    ) {
      res.json({
        unchanged: true,
        version: sharedWorkspace.version,
        serverBootId: SERVER_BOOT_ID,
      });
      return;
    }
    res.json({
      snapshot: {
        ...sharedWorkspace,
        serverBootId: SERVER_BOOT_ID,
      },
    });
  });

  app.get('/api/workspace/stream', requireAuth, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-store, no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    res.write(
      `event: snapshot\ndata: ${JSON.stringify({ ...sharedWorkspace, serverBootId: SERVER_BOOT_ID })}\n\n`
    );
    sseClients.add(res);

    const keepalive = setInterval(() => {
      if (!res.writableEnded) {
        res.write(': keepalive\n\n');
      }
    }, 15_000);

    req.on('close', () => {
      clearInterval(keepalive);
      sseClients.delete(res);
    });
  });

  app.post('/api/workspace/mutate', requireAuth, (req, res) => {
    const claims = (req as Request & { userClaims: TokenClaims }).userClaims;
    const role = claims.role;
    const payload = req.body;

    if (!payload || typeof payload.type !== 'string') {
      res.status(400).json({ error: 'Valid mutation action type is required.' });
      return;
    }

    if (role === 'smt_readonly' || role === 'smt_department') {
      res.status(403).json({
        error: 'Read-only SMT sessions cannot modify shared operational data.',
      });
      return;
    }

    const isSharedSupplyRegRole =
      role === 'inventory_fulfillment' ||
      role === 'procurement' ||
      role === 'regulatory_affairs';
    const canEditStock = role === 'admin' || isSharedSupplyRegRole;
    const canEditPipeline = role === 'admin' || isSharedSupplyRegRole;
    const canEditKpis = role === 'admin' || role === 'kpi_lead';
    const isAdminUser = role === 'admin';

    let actionSummary = '';

    switch (payload.type) {
      case 'SYNC_NOV_2026_REF': {
        if (!canEditKpis) {
          res.status(403).json({ error: 'Only Admin or Operation Head can sync YTD 2026 KPIs.' });
          return;
        }
        sharedWorkspace.datasetPeriod = 'ytd2026_live';
        sharedWorkspace.liveCsvKpis = null;
        sharedWorkspace.uploadedFileName = 'Nov 2026 Ref Scorecard (All Functions)';
        sharedWorkspace.kpiStatusOverrides = {};
        sharedWorkspace.scenarioOverrides = {};
        sharedWorkspace.approvalOverrides = {};
        actionSummary = 'Synced YTD 2026 Live KPIs with Nov 2026 Ref (All Functions)';
        break;
      }

      case 'DATASET_PERIOD_CHANGE': {
        if (!canEditKpis) {
          res.status(403).json({ error: 'Permission denied for dataset period change.' });
          return;
        }
        const period = payload.datasetPeriod;
        if (period !== 'ytd2026_live' && period !== 'jan2027_csv' && period !== 'nov2026_pdf') {
          res.status(400).json({ error: 'Invalid dataset period.' });
          return;
        }
        sharedWorkspace.datasetPeriod = period;
        actionSummary = `Switched active dataset period to ${period}`;
        break;
      }

      case 'KPI_STATUS_UPSERT': {
        if (!canEditKpis) {
          res.status(403).json({ error: 'Only Admin or KPI Lead can update KPI values.' });
          return;
        }
        const code = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
        if (!/^K([1-9]|1[0-9]|20)$/.test(code) || !payload.update || typeof payload.update !== 'object') {
          res.status(400).json({ error: 'Invalid KPI code or update payload.' });
          return;
        }
        const sanitizedUpdate = {
          ...payload.update,
          ...(typeof payload.update.target === 'string' && payload.update.target.trim()
            ? { target: payload.update.target.trim().slice(0, 40) }
            : {}),
        };
        sharedWorkspace.kpiStatusOverrides = {
          ...sharedWorkspace.kpiStatusOverrides,
          [code]: sanitizedUpdate,
        };
        if (
          payload.update.approval === 'Verified & Approved' ||
          payload.update.approval === 'Pending Verification'
        ) {
          sharedWorkspace.approvalOverrides = {
            ...sharedWorkspace.approvalOverrides,
            [code]: payload.update.approval,
          };
        }
        const actualLabel = typeof payload.update.actualRaw === 'string' ? payload.update.actualRaw : '';
        actionSummary = `Updated KPI ${code}${actualLabel ? ` (${actualLabel})` : ''}`;
        break;
      }

      case 'KPI_STATUS_RESET': {
        if (!canEditKpis) {
          res.status(403).json({ error: 'Only Admin or KPI Lead can reset KPI overrides.' });
          return;
        }
        const code = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
        if (!/^K([1-9]|1[0-9]|20)$/.test(code)) {
          res.status(400).json({ error: 'Invalid KPI code.' });
          return;
        }
        const nextOverrides = { ...sharedWorkspace.kpiStatusOverrides };
        delete nextOverrides[code];
        sharedWorkspace.kpiStatusOverrides = nextOverrides;
        actionSummary = `Restored KPI ${code} to reference value`;
        break;
      }

      case 'KPI_APPROVAL_TOGGLE': {
        if (!canEditKpis) {
          res.status(403).json({ error: 'Only Admin or KPI Lead can toggle KPI approval.' });
          return;
        }
        const code = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
        const approval = payload.approval;
        if (
          !/^K([1-9]|1[0-9]|20)$/.test(code) ||
          (approval !== 'Verified & Approved' && approval !== 'Pending Verification')
        ) {
          res.status(400).json({ error: 'Invalid KPI approval update.' });
          return;
        }
        sharedWorkspace.approvalOverrides = {
          ...sharedWorkspace.approvalOverrides,
          [code]: approval,
        };
        actionSummary = `Marked ${code} as ${approval}`;
        break;
      }

      case 'KPI_SCENARIO_APPLY': {
        if (!canEditKpis) {
          res.status(403).json({ error: 'Only Admin or KPI Lead can apply formula scenarios.' });
          return;
        }
        const code = typeof payload.code === 'string' ? payload.code.trim().toUpperCase() : '';
        const formattedActual =
          typeof payload.formattedActual === 'string' ? payload.formattedActual.trim() : '';
        if (!/^K([1-9]|1[0-9]|20)$/.test(code) || !formattedActual) {
          res.status(400).json({ error: 'Invalid KPI scenario payload.' });
          return;
        }
        sharedWorkspace.scenarioOverrides = {
          ...sharedWorkspace.scenarioOverrides,
          [code]: formattedActual,
        };
        actionSummary = `Applied formula value for ${code}: ${formattedActual}`;
        break;
      }

      case 'KPI_CSV_UPLOAD': {
        if (!canEditKpis) {
          res.status(403).json({ error: 'Only Admin or KPI Lead can import KPI CSVs.' });
          return;
        }
        if (!Array.isArray(payload.kpis) || payload.kpis.length === 0 || payload.kpis.length > 30) {
          res.status(400).json({ error: 'KPI CSV payload must contain 1–30 records.' });
          return;
        }
        const fileName =
          typeof payload.fileName === 'string' ? payload.fileName.slice(0, 120) : 'KPI Import.csv';
        sharedWorkspace.liveCsvKpis = payload.kpis;
        sharedWorkspace.uploadedFileName = fileName;
        sharedWorkspace.datasetPeriod = 'ytd2026_live';
        sharedWorkspace.scenarioOverrides = {};
        actionSummary = `Imported KPI CSV (${fileName})`;
        break;
      }

      case 'KPI_CSV_RESET': {
        if (!canEditKpis) {
          res.status(403).json({ error: 'Only Admin or KPI Lead can reset KPI CSV.' });
          return;
        }
        sharedWorkspace.liveCsvKpis = null;
        sharedWorkspace.uploadedFileName = null;
        sharedWorkspace.scenarioOverrides = {};
        sharedWorkspace.kpiStatusOverrides = {};
        actionSummary = 'Restored KPI ledger to Nov 2026 Reference';
        break;
      }

      case 'STOCK_UPDATE': {
        if (!canEditStock) {
          res.status(403).json({
            error: 'Only Inventory & Fulfillment or Admin can update stock status.',
          });
          return;
        }
        if (!Array.isArray(payload.skus) || payload.skus.length > 50) {
          res.status(400).json({ error: 'Invalid stock SKU array (max 50 items).' });
          return;
        }
        const summaryLabel =
          typeof payload.summaryLabel === 'string' && payload.summaryLabel.trim()
            ? payload.summaryLabel.trim().slice(0, 140)
            : `Updated ${payload.skus.length} stock SKUs`;
        sharedWorkspace.skus = payload.skus;
        sharedWorkspace.inventoryMeta = {
          hasLiveEdits: true,
          importStatusLabel: summaryLabel,
        };
        actionSummary = summaryLabel;
        break;
      }

      case 'PIPELINE_UPDATE': {
        if (!canEditPipeline) {
          res.status(403).json({
            error: 'Only Procurement Team or Admin can update shipment pipeline.',
          });
          return;
        }
        if (
          !Array.isArray(payload.orders) ||
          payload.orders.length > 50 ||
          !Array.isArray(payload.skus) ||
          payload.skus.length > 50
        ) {
          res.status(400).json({ error: 'Invalid procurement pipeline update payload.' });
          return;
        }
        const summaryLabel =
          typeof payload.summaryLabel === 'string' && payload.summaryLabel.trim()
            ? payload.summaryLabel.trim().slice(0, 140)
            : `Updated ${payload.orders.length} procurement shipments`;
        sharedWorkspace.orders = payload.orders;
        sharedWorkspace.skus = payload.skus;
        sharedWorkspace.inventoryMeta = {
          hasLiveEdits: true,
          importStatusLabel: summaryLabel,
        };
        actionSummary = summaryLabel;
        break;
      }

      case 'MONITORING_ROWS_SAVE': {
        if (!canEditStock && !canEditPipeline) {
          res.status(403).json({
            error: 'Only Inventory, Procurement, Regulatory, or Admin can update monitoring rows.',
          });
          return;
        }
        if (!Array.isArray(payload.rows) || payload.rows.length > 100) {
          res.status(400).json({ error: 'Invalid monitoring rows array (max 100 items).' });
          return;
        }
        const normalizedRows = (payload.rows as NationalMonitoringRow[]).map((r, idx) =>
          recomputeMonitoringRow({
            ...r,
            sNo: idx + 1,
            updatedAt: new Date().toISOString().slice(0, 10),
            updatedBy: claims.displayName,
          })
        );
        const derived = deriveSkusAndOrdersFromMonitoring(normalizedRows);
        const summaryLabel =
          typeof payload.summaryLabel === 'string' && payload.summaryLabel.trim()
            ? payload.summaryLabel.trim().slice(0, 140)
            : `Updated National Stock & Pipeline Monitoring (${normalizedRows.length} items)`;

        sharedWorkspace.monitoringRows = normalizedRows;
        sharedWorkspace.skus =
          Array.isArray(payload.skus) && payload.skus.length <= 100 ? payload.skus : derived.skus;
        sharedWorkspace.orders =
          Array.isArray(payload.orders) && payload.orders.length <= 100
            ? payload.orders
            : derived.orders;
        sharedWorkspace.inventoryMeta = {
          hasLiveEdits: true,
          importStatusLabel: summaryLabel,
        };
        actionSummary = summaryLabel;
        break;
      }

      case 'INVENTORY_CLEAR': {
        if (!canEditStock && !canEditPipeline) {
          res.status(403).json({ error: 'Permission denied to clear inventory data.' });
          return;
        }
        sharedWorkspace.skus = [];
        sharedWorkspace.orders = [];
        sharedWorkspace.monitoringRows = [];
        sharedWorkspace.monthlyRiskOverrides = {};
        sharedWorkspace.inventoryMeta = { hasLiveEdits: false, importStatusLabel: null };
        actionSummary = 'Cleared inventory SKUs & pipeline orders';
        break;
      }

      case 'MONTHLY_RISK_UPSERT': {
        if (!canEditStock && !canEditPipeline) {
          res.status(403).json({
            error: 'Only Inventory, Procurement, Regulatory, or Admin can update monthly risk plans.',
          });
          return;
        }
        const skuId = typeof payload.skuId === 'string' ? payload.skuId.trim() : '';
        if (!skuId || skuId.length > 80 || !payload.override || typeof payload.override !== 'object') {
          res.status(400).json({ error: 'Valid SKU ID and monthly risk plan payload required.' });
          return;
        }
        const ov = payload.override as Record<string, unknown>;
        const rawMinMos = Number(ov.minMosMonths);
        const minMosMonths =
          Number.isFinite(rawMinMos) && rawMinMos >= 1 && rawMinMos <= 11
            ? Math.round(rawMinMos)
            : 6;
        const cleanOverride = {
          minMosMonths,
          movementHistoryNote:
            typeof ov.movementHistoryNote === 'string' ? ov.movementHistoryNote.slice(0, 160) : '',
          mitigationAction:
            typeof ov.mitigationAction === 'string' ? ov.mitigationAction.slice(0, 400) : '',
          mitigationOwner:
            typeof ov.mitigationOwner === 'string' ? ov.mitigationOwner.slice(0, 80) : '',
          targetCompletionDate:
            typeof ov.targetCompletionDate === 'string'
              ? ov.targetCompletionDate.slice(0, 32)
              : '',
          mitigationStatus:
            ov.mitigationStatus === 'In Progress' || ov.mitigationStatus === 'Mitigated'
              ? ov.mitigationStatus
              : 'Open',
          updatedAt: new Date().toISOString().slice(0, 10),
          updatedBy: claims.displayName,
        };
        sharedWorkspace.monthlyRiskOverrides = {
          ...(sharedWorkspace.monthlyRiskOverrides ?? {}),
          [skuId]: cleanOverride,
        };
        actionSummary = `Updated Monthly Risk Mitigation Plan for ${skuId} (${minMosMonths}m safety stock)`;
        break;
      }

      case 'MONTHLY_RISK_BULK_SAVE': {
        if (!canEditStock && !canEditPipeline) {
          res.status(403).json({
            error: 'Only Inventory, Procurement, Regulatory, or Admin can import monthly risk plans.',
          });
          return;
        }
        if (!payload.overrides || typeof payload.overrides !== 'object') {
          res.status(400).json({ error: 'Invalid monthly risk overrides map.' });
          return;
        }
        const entries = Object.entries(payload.overrides as Record<string, unknown>).slice(0, 60);
        const nextMap: Record<string, Record<string, unknown>> = {};
        for (const [key, val] of entries) {
          if (!val || typeof val !== 'object') continue;
          const v = val as Record<string, unknown>;
          const rawMinMos = Number(v.minMosMonths);
          nextMap[key.slice(0, 80)] = {
            minMosMonths:
              Number.isFinite(rawMinMos) && rawMinMos >= 1 && rawMinMos <= 11
                ? Math.round(rawMinMos)
                : 6,
            movementHistoryNote:
              typeof v.movementHistoryNote === 'string' ? v.movementHistoryNote.slice(0, 160) : '',
            mitigationAction:
              typeof v.mitigationAction === 'string' ? v.mitigationAction.slice(0, 400) : '',
            mitigationOwner:
              typeof v.mitigationOwner === 'string' ? v.mitigationOwner.slice(0, 80) : '',
            targetCompletionDate:
              typeof v.targetCompletionDate === 'string' ? v.targetCompletionDate.slice(0, 32) : '',
            mitigationStatus:
              v.mitigationStatus === 'In Progress' || v.mitigationStatus === 'Mitigated'
                ? v.mitigationStatus
                : 'Open',
            updatedAt: new Date().toISOString().slice(0, 10),
            updatedBy: claims.displayName,
          };
        }
        if (payload.skus !== undefined) {
          if (!Array.isArray(payload.skus) || payload.skus.length > 50) {
            res.status(400).json({ error: 'Invalid stock SKU payload (max 50 SKUs).' });
            return;
          }
          sharedWorkspace.skus = payload.skus;
        }
        sharedWorkspace.monthlyRiskOverrides = nextMap;
        actionSummary =
          typeof payload.summaryLabel === 'string' && payload.summaryLabel.trim()
            ? payload.summaryLabel.trim().slice(0, 140)
            : `Updated Monthly Risk Mitigation Plans (${entries.length} SKUs)`;
        if (payload.skus !== undefined) {
          sharedWorkspace.inventoryMeta = {
            hasLiveEdits: true,
            importStatusLabel: actionSummary,
          };
        }
        break;
      }

      case 'TASK_TOGGLE': {
        const taskId = typeof payload.taskId === 'string' ? payload.taskId.trim() : '';
        const targetTask = sharedWorkspace.tasks.find((t) => t.id === taskId);
        if (!targetTask) {
          res.status(404).json({ error: 'Task not found.' });
          return;
        }
        const allowedForTask =
          role === 'admin' ||
          role === 'kpi_lead' ||
          (isSharedSupplyRegRole &&
            (targetTask.department === 'LOGISTICS & INVENTORY' ||
              targetTask.department === 'PROCUREMENT' ||
              targetTask.department === 'REGULATORY AFFAIRS'));
        if (!allowedForTask) {
          res.status(403).json({
            error: `Your role cannot update tasks owned by ${targetTask.department}.`,
          });
          return;
        }
        const nextCompleted = !targetTask.completed;
        sharedWorkspace.tasks = sharedWorkspace.tasks.map((t) =>
          t.id === taskId ? { ...t, completed: nextCompleted, verified: nextCompleted } : t
        );
        actionSummary = `${nextCompleted ? 'Completed' : 'Reopened'} task: ${targetTask.title}`;
        break;
      }

      case 'SMT_REVIEW_ADD': {
        if (!isAdminUser) {
          res.status(403).json({ error: 'Only Admin can record SMT executive reviews.' });
          return;
        }
        const rev = payload.review;
        if (!rev || typeof rev.summary !== 'string' || !rev.summary.trim()) {
          res.status(400).json({ error: 'Valid SMT review summary is required.' });
          return;
        }
        const newReview = {
          id: `smt-${Date.now()}`,
          period: String(rev.period || 'YTD 2026 · SMT Review').slice(0, 120),
          chair: String(rev.chair || 'Head of Operations').slice(0, 80),
          status:
            rev.status === 'Approved' || rev.status === 'In Review'
              ? rev.status
              : ('Action Required' as const),
          summary: rev.summary.trim().slice(0, 1200),
          decisions: Array.isArray(rev.decisions)
            ? rev.decisions.slice(0, 20).map((d: unknown) => String(d).slice(0, 300))
            : [],
          recordedBy: String(rev.recordedBy || claims.displayName).slice(0, 100),
          recordedDate: String(rev.recordedDate || new Date().toISOString().slice(0, 10)).slice(
            0,
            24
          ),
        };
        sharedWorkspace.reviews = [newReview, ...sharedWorkspace.reviews].slice(0, 30);
        actionSummary = `Recorded SMT review (${newReview.status})`;
        break;
      }

      case 'SMT_DECISION_ADD': {
        if (!isAdminUser) {
          res.status(403).json({ error: 'Only Admin can add SMT review action items.' });
          return;
        }
        const reviewId = typeof payload.reviewId === 'string' ? payload.reviewId : '';
        const decisionText =
          typeof payload.decisionText === 'string' ? payload.decisionText.trim() : '';
        if (!reviewId || decisionText.length < 3) {
          res.status(400).json({ error: 'Valid review ID and decision text are required.' });
          return;
        }
        sharedWorkspace.reviews = sharedWorkspace.reviews.map((rev) =>
          rev.id === reviewId
            ? { ...rev, decisions: [...rev.decisions, decisionText.slice(0, 300)].slice(0, 30) }
            : rev
        );
        actionSummary = 'Added SMT follow-up decision';
        break;
      }

      case 'MONTHLY_SPEND_SAVE': {
        if (!canEditKpis) {
          res.status(403).json({ error: 'Only Admin or KPI Lead can update monthly spend.' });
          return;
        }
        if (!Array.isArray(payload.monthlySpend) || payload.monthlySpend.length > 36) {
          res.status(400).json({ error: 'Invalid monthly spend ledger.' });
          return;
        }
        sharedWorkspace.monthlySpend = payload.monthlySpend;
        actionSummary =
          typeof payload.summaryLabel === 'string' && payload.summaryLabel.trim()
            ? payload.summaryLabel.trim().slice(0, 120)
            : `Updated monthly spend ledger (${payload.monthlySpend.length} months)`;
        break;
      }

      case 'THRESHOLD_CONFIG_SAVE': {
        if (!isAdminUser) {
          res.status(403).json({ error: 'Only Admin can update threshold alert settings.' });
          return;
        }
        if (!payload.thresholdConfig || typeof payload.thresholdConfig !== 'object') {
          res.status(400).json({ error: 'Invalid threshold configuration.' });
          return;
        }
        sharedWorkspace.thresholdConfig = payload.thresholdConfig;
        actionSummary = 'Updated threshold SLA alert rules';
        break;
      }

      case 'WORKSPACE_RESET_CLEAN': {
        if (!isAdminUser) {
          res.status(403).json({ error: 'Only Admin can reset the shared workspace.' });
          return;
        }
        const currentVersion = sharedWorkspace.version;
        const nextClean = createDefaultSharedWorkspace();
        nextClean.version = currentVersion;
        nextClean.tasks = SEED_ROUTINE_TASKS.map((t) => ({
          ...t,
          completed: false,
          verified: false,
        }));
        sharedWorkspace = nextClean;
        actionSummary = 'Reset shared operations workspace';
        break;
      }

      default:
        res.status(400).json({ error: `Unsupported mutation action: ${payload.type}` });
        return;
    }

    const activityEntry: WorkspaceActivityEntry = {
      id: `act-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      username: claims.username,
      displayName: claims.displayName,
      role: claims.role,
      action: actionSummary,
      timestamp: new Date().toISOString(),
    };

    sharedWorkspace.serverBootId = SERVER_BOOT_ID;
    sharedWorkspace.version += 1;
    sharedWorkspace.lastUpdatedBy = activityEntry;
    sharedWorkspace.activityFeed = [activityEntry, ...sharedWorkspace.activityFeed].slice(0, 25);

    saveSharedWorkspaceToDisk(sharedWorkspace);
    broadcastWorkspaceEvent('workspace_update', sharedWorkspace);

    res.json({ ok: true, snapshot: sharedWorkspace });
  });

  app.get('/api/auth/admin/access-rules', requireAdmin, (_req, res) => {
    res.json({
      adminIsDefault: adminPasswordRecord.isDefault,
      adminEnvLocked: Boolean(ENV_ADMIN_PASSCODE),
      rolePasscodeRequired: {
        inventory_fulfillment: rolePolicies.inventory_fulfillment.requiresPasscode,
        procurement: rolePolicies.procurement.requiresPasscode,
        regulatory_affairs: rolePolicies.regulatory_affairs.requiresPasscode,
        kpi_lead: rolePolicies.kpi_lead.requiresPasscode,
        smt_readonly: rolePolicies.smt_readonly.requiresPasscode,
        smt_department: rolePolicies.smt_department.requiresPasscode,
      },
      emailRoleDirectory,
      smtRoster,
      users: registeredUsers.map(sanitizeUserForClient),
    });
  });

  // Admin-Controlled User Registration & Credential Directory
  app.get('/api/auth/admin/users', requireAdmin, (_req, res) => {
    res.json({ users: registeredUsers.map(sanitizeUserForClient) });
  });

  app.post('/api/auth/admin/users', requireAdmin, (req, res) => {
    const claims = (req as Request & { userClaims: TokenClaims }).userClaims;
    const rawUsername =
      typeof req.body?.username === 'string' ? req.body.username.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName.trim() : '';
    const department =
      typeof req.body?.department === 'string' ? req.body.department.trim() : '';
    const role = req.body?.role;
    const requestedLanding = req.body?.landingSection as NavSection | undefined;

    if (!/^[a-z0-9._-]{2,40}$/.test(rawUsername)) {
      res.status(400).json({
        error: 'Username must be 2–40 lowercase letters, numbers, dots, underscores, or hyphens.',
      });
      return;
    }
    if (rawUsername === 'admin') {
      res.status(400).json({ error: 'Reserved username "admin" cannot be duplicated.' });
      return;
    }
    if (registeredUsers.some((u) => u.username.toLowerCase() === rawUsername)) {
      res.status(409).json({ error: `Username "${rawUsername}" is already registered.` });
      return;
    }
    if (password.length < 4 || password.length > 128) {
      res.status(400).json({ error: 'Password must be between 4 and 128 characters.' });
      return;
    }
    if (!displayName || displayName.length > 100) {
      res.status(400).json({ error: 'Full name / display name is required (max 100 chars).' });
      return;
    }
    if (!isTeamRole(role)) {
      res.status(400).json({ error: 'Select a valid team or SMT role.' });
      return;
    }

    const landingSection = resolveRoleLandingSection(role, requestedLanding);
    const created: RegisteredUserRecord = {
      id: `usr-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
      username: rawUsername,
      displayName,
      department: department || ROLE_DISPLAY_NAMES[role],
      role,
      landingSection,
      active: true,
      passwordRecord: hashSecret(password),
      createdAt: new Date().toISOString(),
      createdBy: claims.username || 'admin',
    };

    registeredUsers = [created, ...registeredUsers];
    saveRegisteredUsersToDisk(registeredUsers);
    res.status(201).json({
      ok: true,
      user: sanitizeUserForClient(created),
      users: registeredUsers.map(sanitizeUserForClient),
    });
  });

  app.patch('/api/auth/admin/users/:id', requireAdmin, (req, res) => {
    const userId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const idx = registeredUsers.findIndex((u) => u.id === userId);
    if (idx === -1) {
      res.status(404).json({ error: 'Registered user not found.' });
      return;
    }

    const current = registeredUsers[idx];
    const nextRole: Exclude<AppRoleId, 'admin'> = isTeamRole(req.body?.role)
      ? req.body.role
      : current.role;

    const nextDisplayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 100)
        : current.displayName;
    const nextDepartment =
      typeof req.body?.department === 'string' && req.body.department.trim()
        ? req.body.department.trim().slice(0, 100)
        : current.department;
    const nextActive =
      typeof req.body?.active === 'boolean' ? req.body.active : current.active;

    let nextPasswordRecord = current.passwordRecord;
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';
    if (newPassword) {
      if (newPassword.length < 4 || newPassword.length > 128) {
        res.status(400).json({ error: 'New password must be between 4 and 128 characters.' });
        return;
      }
      nextPasswordRecord = hashSecret(newPassword);
    }

    const requestedLanding =
      typeof req.body?.landingSection === 'string'
        ? (req.body.landingSection as NavSection)
        : current.landingSection;

    const updated: RegisteredUserRecord = {
      ...current,
      displayName: nextDisplayName,
      department: nextDepartment,
      role: nextRole,
      landingSection: resolveRoleLandingSection(nextRole, requestedLanding),
      active: nextActive,
      passwordRecord: nextPasswordRecord,
    };

    registeredUsers = registeredUsers.map((u, i) => (i === idx ? updated : u));
    saveRegisteredUsersToDisk(registeredUsers);
    res.json({
      ok: true,
      user: sanitizeUserForClient(updated),
      users: registeredUsers.map(sanitizeUserForClient),
    });
  });

  app.delete('/api/auth/admin/users/:id', requireAdmin, (req, res) => {
    const userId = typeof req.params.id === 'string' ? req.params.id.trim() : '';
    const exists = registeredUsers.some((u) => u.id === userId);
    if (!exists) {
      res.status(404).json({ error: 'Registered user not found.' });
      return;
    }
    registeredUsers = registeredUsers.filter((u) => u.id !== userId);
    saveRegisteredUsersToDisk(registeredUsers);
    res.json({
      ok: true,
      users: registeredUsers.map(sanitizeUserForClient),
    });
  });

  app.post('/api/auth/admin/smt-roster', requireAdmin, (req, res) => {
    const memberId = typeof req.body?.id === 'string' ? req.body.id.trim() : '';
    const member = smtRoster.find((m) => m.id === memberId);
    if (!member) {
      res.status(404).json({ error: 'SMT roster member not found.' });
      return;
    }

    if (typeof req.body?.accessGranted === 'boolean') {
      member.accessGranted = req.body.accessGranted;
    }

    if (req.body?.assignedRole !== undefined) {
      if (!isTeamRole(req.body.assignedRole)) {
        res.status(400).json({ error: 'Invalid assigned role for SMT member.' });
        return;
      }
      member.assignedRole = req.body.assignedRole;
    }

    if (req.body?.orientationStatus !== undefined) {
      const nextStatus = req.body.orientationStatus;
      if (
        nextStatus !== 'Completed' &&
        nextStatus !== 'Scheduled' &&
        nextStatus !== 'Not Started'
      ) {
        res.status(400).json({ error: 'Invalid orientation status.' });
        return;
      }
      member.orientationStatus = nextStatus;
    }

    if (typeof req.body?.email === 'string') {
      const nextEmail = req.body.email.trim().toLowerCase();
      if (nextEmail && (!nextEmail.includes('@') || nextEmail.length > 200)) {
        res.status(400).json({ error: 'Enter a valid email address.' });
        return;
      }
      if (member.email && member.email !== nextEmail && member.email !== 'ahmedseid436@gmail.com') {
        delete emailRoleDirectory[member.email];
      }
      member.email = nextEmail;
      if (nextEmail && nextEmail !== 'ahmedseid436@gmail.com') {
        emailRoleDirectory[nextEmail] = member.assignedRole;
      }
    } else if (member.email && member.email !== 'ahmedseid436@gmail.com') {
      emailRoleDirectory[member.email] = member.assignedRole;
    }

    res.json({
      ok: true,
      smtRoster,
      emailRoleDirectory,
    });
  });

  app.post('/api/auth/admin/password', requireAdmin, (req, res) => {
    if (ENV_ADMIN_PASSCODE) {
      res.status(400).json({
        error: 'Administrator password is managed via environment configuration.',
      });
      return;
    }
    const currentPassword =
      typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
    const newPassword =
      typeof req.body?.newPassword === 'string' ? req.body.newPassword.trim() : '';

    if (!verifySecret(currentPassword, adminPasswordRecord)) {
      res.status(401).json({ error: 'Current administrator password is incorrect.' });
      return;
    }
    if (newPassword.length < 4 || newPassword.length > 128) {
      res.status(400).json({ error: 'New password must be between 4 and 128 characters.' });
      return;
    }

    adminPasswordRecord = {
      ...hashSecret(newPassword),
      isDefault: false,
    };

    res.json({ ok: true, adminIsDefault: false });
  });

  app.post('/api/auth/admin/role-policy', requireAdmin, (req, res) => {
    const role = req.body?.role;
    const requiresPasscode = Boolean(req.body?.requiresPasscode);
    const newPasscode =
      typeof req.body?.newPasscode === 'string' ? req.body.newPasscode.trim() : '';

    if (!isTeamRole(role)) {
      res.status(400).json({ error: 'Invalid team role.' });
      return;
    }

    if (requiresPasscode) {
      if (newPasscode) {
        if (newPasscode.length < 4 || newPasscode.length > 128) {
          res.status(400).json({ error: 'Team passcode must be 4–128 characters.' });
          return;
        }
        rolePolicies[role] = {
          requiresPasscode: true,
          passcodeRecord: hashSecret(newPasscode),
        };
      } else if (!rolePolicies[role].passcodeRecord) {
        res.status(400).json({ error: 'Enter a passcode to lock this role.' });
        return;
      } else {
        rolePolicies[role].requiresPasscode = true;
      }
    } else {
      rolePolicies[role] = {
        requiresPasscode: false,
        passcodeRecord: rolePolicies[role].passcodeRecord,
      };
    }

    res.json({
      ok: true,
      rolePasscodeRequired: {
        inventory_fulfillment: rolePolicies.inventory_fulfillment.requiresPasscode,
        procurement: rolePolicies.procurement.requiresPasscode,
        regulatory_affairs: rolePolicies.regulatory_affairs.requiresPasscode,
        kpi_lead: rolePolicies.kpi_lead.requiresPasscode,
        smt_readonly: rolePolicies.smt_readonly.requiresPasscode,
        smt_department: rolePolicies.smt_department.requiresPasscode,
      },
    });
  });

  app.post('/api/auth/admin/email-role', requireAdmin, (req, res) => {
    const action = req.body?.action === 'remove' ? 'remove' : 'assign';
    const email =
      typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const role = req.body?.role;

    if (!email || !email.includes('@') || email.length > 200) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }

    if (action === 'remove') {
      if (email === 'ahmedseid436@gmail.com') {
        res.status(400).json({ error: 'Primary owner admin email cannot be removed.' });
        return;
      }
      delete emailRoleDirectory[email];
      res.json({ ok: true, emailRoleDirectory });
      return;
    }

    if (!isAnyRole(role)) {
      res.status(400).json({ error: 'Select a valid role.' });
      return;
    }

    emailRoleDirectory[email] = role;
    res.json({ ok: true, emailRoleDirectory });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`DKT Ethiopia Operations server listening on http://0.0.0.0:${port}`);
  });
}

void startServer();
