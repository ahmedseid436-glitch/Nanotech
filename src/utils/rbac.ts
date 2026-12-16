import type { AppRoleId, DepartmentKey, NavSection } from '../types/dashboard';

export interface RolePermissions {
  canEditStock: boolean;
  canEditPipeline: boolean;
  canEditKpis: boolean;
  canEditThresholds: boolean;
  canEditSmtReview: boolean;
  canEditDepartmentTasks: boolean;
  editableTaskDepartments: DepartmentKey[];
  canPresentSmt: boolean;
  canManageAccess: boolean;
  isReadOnly: boolean;
  hideOperationsKpis: boolean;
}

export interface RoleDefinition {
  id: AppRoleId;
  label: string;
  shortLabel: string;
  team: string;
  defaultUsername: string;
  defaultLanding: NavSection;
  allowedSections: NavSection[];
  scopeSummary: string;
  permissions: RolePermissions;
}

const SHARED_OPERATIONS_SUPPLY_REG_PERMISSIONS: RolePermissions = {
  canEditStock: true,
  canEditPipeline: true,
  canEditKpis: false,
  canEditThresholds: false,
  canEditSmtReview: false,
  canEditDepartmentTasks: true,
  editableTaskDepartments: [
    'LOGISTICS & INVENTORY',
    'PROCUREMENT',
    'REGULATORY AFFAIRS',
  ],
  canPresentSmt: false,
  canManageAccess: false,
  isReadOnly: false,
  hideOperationsKpis: false,
};

const SHARED_OPERATIONS_SUPPLY_REG_SECTIONS: NavSection[] = [
  'inventory',
  'kpis',
  'calculator',
];

export const ROLE_DEFINITIONS: Record<AppRoleId, RoleDefinition> = {
  admin: {
    id: 'admin',
    label: 'System Administrator',
    shortLabel: 'Admin',
    team: 'Operations System Control',
    defaultUsername: 'admin',
    defaultLanding: 'overview',
    allowedSections: ['overview', 'inventory', 'kpis', 'calculator', 'smt'],
    scopeSummary:
      'Full control over user registration, all dashboards, weekly stock & pipeline updates, KPI updates, thresholds, and SMT sign-off.',
    permissions: {
      canEditStock: true,
      canEditPipeline: true,
      canEditKpis: true,
      canEditThresholds: true,
      canEditSmtReview: true,
      canEditDepartmentTasks: true,
      editableTaskDepartments: [
        'LOGISTICS & INVENTORY',
        'PROCUREMENT',
        'REGULATORY AFFAIRS',
        'MIS / IT',
      ],
      canPresentSmt: true,
      canManageAccess: true,
      isReadOnly: false,
      hideOperationsKpis: false,
    },
  },
  inventory_fulfillment: {
    id: 'inventory_fulfillment',
    label: 'Inventory & Fulfillment (Supply & Regulatory Role)',
    shortLabel: 'Inv / Ops Role',
    team: 'Inventory, Procurement & Regulatory Operations',
    defaultUsername: 'inventory',
    defaultLanding: 'inventory',
    allowedSections: [...SHARED_OPERATIONS_SUPPLY_REG_SECTIONS],
    scopeSummary:
      'Unified operations role for Inventory & Fulfillment, Procurement, and Regulatory Affairs: manages weekly stock status and pipeline shipments; views function KPIs (targets & actuals editable only by Admin and Operation Head).',
    permissions: { ...SHARED_OPERATIONS_SUPPLY_REG_PERMISSIONS },
  },
  procurement: {
    id: 'procurement',
    label: 'Procurement Team (Supply & Regulatory Role)',
    shortLabel: 'Proc / Ops Role',
    team: 'Inventory, Procurement & Regulatory Operations',
    defaultUsername: 'procurement',
    defaultLanding: 'inventory',
    allowedSections: [...SHARED_OPERATIONS_SUPPLY_REG_SECTIONS],
    scopeSummary:
      'Unified operations role for Inventory & Fulfillment, Procurement, and Regulatory Affairs: manages weekly stock status and pipeline shipments; views function KPIs (targets & actuals editable only by Admin and Operation Head).',
    permissions: { ...SHARED_OPERATIONS_SUPPLY_REG_PERMISSIONS },
  },
  regulatory_affairs: {
    id: 'regulatory_affairs',
    label: 'Regulatory Affairs (Supply & Regulatory Role)',
    shortLabel: 'Reg / Ops Role',
    team: 'Inventory, Procurement & Regulatory Operations',
    defaultUsername: 'regulatory',
    defaultLanding: 'inventory',
    allowedSections: [...SHARED_OPERATIONS_SUPPLY_REG_SECTIONS],
    scopeSummary:
      'Unified operations role for Inventory & Fulfillment, Procurement, and Regulatory Affairs: manages weekly stock status and pipeline shipments; views function KPIs (targets & actuals editable only by Admin and Operation Head).',
    permissions: { ...SHARED_OPERATIONS_SUPPLY_REG_PERMISSIONS },
  },
  kpi_lead: {
    id: 'kpi_lead',
    label: 'Operation Head (Assaye) · KPI & Function Manager',
    shortLabel: 'Ops Head (Assaye)',
    team: 'Departmental Performance & SLA',
    defaultUsername: 'kpis',
    defaultLanding: 'kpis',
    allowedSections: ['kpis', 'calculator', 'overview'],
    scopeSummary:
      'Updates K1–K20 monthly status, runs KPI Formula Engine scenarios, presents SMT Boardroom Deck, and validates departmental function KPIs.',
    permissions: {
      canEditStock: false,
      canEditPipeline: false,
      canEditKpis: true,
      canEditThresholds: false,
      canEditSmtReview: false,
      canEditDepartmentTasks: true,
      editableTaskDepartments: [
        'LOGISTICS & INVENTORY',
        'PROCUREMENT',
        'REGULATORY AFFAIRS',
        'MIS / IT',
      ],
      canPresentSmt: true,
      canManageAccess: false,
      isReadOnly: false,
      hideOperationsKpis: false,
    },
  },
  smt_readonly: {
    id: 'smt_readonly',
    label: 'SMT Executive (CD & Deputy CD · Read-Only)',
    shortLabel: 'CD / DCD SMT',
    team: 'Senior Management Executive (CD & DCD)',
    defaultUsername: 'cd',
    defaultLanding: 'overview',
    allowedSections: ['overview', 'inventory', 'kpis', 'smt'],
    scopeSummary:
      'Read-only executive access across all KPIs (Executive Overview & KPI Ledger), Monthly Stock Status, Pipeline Order Status, and SMT Boardroom Review (SMT Present restricted to Operation Head Assaye & Admin).',
    permissions: {
      canEditStock: false,
      canEditPipeline: false,
      canEditKpis: false,
      canEditThresholds: false,
      canEditSmtReview: false,
      canEditDepartmentTasks: false,
      editableTaskDepartments: [],
      canPresentSmt: false,
      canManageAccess: false,
      isReadOnly: true,
      hideOperationsKpis: false,
    },
  },
  smt_department: {
    id: 'smt_department',
    label: 'Department SMT (Sales / Program / Marketing)',
    shortLabel: 'Dept SMT',
    team: 'Departmental SMT (Read-Only Stock & Pipeline)',
    defaultUsername: 'sales',
    defaultLanding: 'inventory',
    allowedSections: ['inventory'],
    scopeSummary:
      'Read-only access strictly to Weekly Stock Status and Pipeline Shipment Status; hides Function Managers’ Operations KPIs.',
    permissions: {
      canEditStock: false,
      canEditPipeline: false,
      canEditKpis: false,
      canEditThresholds: false,
      canEditSmtReview: false,
      canEditDepartmentTasks: false,
      editableTaskDepartments: [],
      canPresentSmt: false,
      canManageAccess: false,
      isReadOnly: true,
      hideOperationsKpis: true,
    },
  },
};

export const TEAM_ROLE_ORDER: Array<Exclude<AppRoleId, 'admin'>> = [
  'inventory_fulfillment',
  'procurement',
  'regulatory_affairs',
  'kpi_lead',
  'smt_readonly',
  'smt_department',
];

export const ROLE_REGISTER_DEPARTMENT_PRESETS: Array<{
  label: string;
  defaultRole: Exclude<AppRoleId, 'admin'>;
  defaultLanding: NavSection;
}> = [
  { label: 'Inventory & Fulfillment', defaultRole: 'inventory_fulfillment', defaultLanding: 'inventory' },
  { label: 'Procurement', defaultRole: 'procurement', defaultLanding: 'inventory' },
  { label: 'Regulatory Affairs', defaultRole: 'regulatory_affairs', defaultLanding: 'inventory' },
  { label: 'Operations / MIS KPI Manager (Assaye)', defaultRole: 'kpi_lead', defaultLanding: 'kpis' },
  { label: 'Country Director (CD)', defaultRole: 'smt_readonly', defaultLanding: 'overview' },
  { label: 'Deputy Country Director (DCD)', defaultRole: 'smt_readonly', defaultLanding: 'overview' },
  { label: 'Sales (Department SMT)', defaultRole: 'smt_department', defaultLanding: 'inventory' },
  { label: 'Program (Department SMT)', defaultRole: 'smt_department', defaultLanding: 'inventory' },
  { label: 'Marketing (Department SMT)', defaultRole: 'smt_department', defaultLanding: 'inventory' },
];

export function isValidRoleId(role: unknown): role is AppRoleId {
  return (
    typeof role === 'string' &&
    (role === 'admin' ||
      role === 'inventory_fulfillment' ||
      role === 'procurement' ||
      role === 'regulatory_affairs' ||
      role === 'kpi_lead' ||
      role === 'smt_readonly' ||
      role === 'smt_department')
  );
}

export function getRoleDefinition(role: AppRoleId): RoleDefinition {
  return ROLE_DEFINITIONS[role] ?? ROLE_DEFINITIONS.smt_department;
}

export function isSectionAllowedForRole(role: AppRoleId, section: NavSection): boolean {
  return getRoleDefinition(role).allowedSections.includes(section);
}

export function resolveLandingSection(
  role: AppRoleId,
  requestedSection?: NavSection | null
): NavSection {
  const def = getRoleDefinition(role);
  if (requestedSection && def.allowedSections.includes(requestedSection)) {
    return requestedSection;
  }
  return def.defaultLanding;
}

export function getRecommendedRoleForSection(section: NavSection): AppRoleId {
  switch (section) {
    case 'inventory':
      return 'inventory_fulfillment';
    case 'kpis':
    case 'calculator':
      return 'kpi_lead';
    case 'smt':
      return 'smt_readonly';
    case 'overview':
    default:
      return 'admin';
  }
}
