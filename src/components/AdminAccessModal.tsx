import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  KeyRound,
  Search,
  Shield,
  Trash2,
  UserCog,
  UserPlus,
  X,
} from 'lucide-react';
import type {
  AppRoleId,
  NavSection,
  RegisteredUserPublic,
} from '../types/dashboard';
import {
  ROLE_DEFINITIONS,
  ROLE_REGISTER_DEPARTMENT_PRESETS,
  TEAM_ROLE_ORDER,
} from '../utils/rbac';
import { buildAppShortcutUrl } from './LoginPage';

interface AdminAccessModalProps {
  open: boolean;
  authToken: string | null;
  activePreviewRole: AppRoleId | null;
  onChangePreviewRole: (role: AppRoleId | null) => void;
  onClose: () => void;
  onNotify: (message: string) => void;
}

const SECTION_LABEL_MAP: Record<NavSection, string> = {
  overview: 'Executive Overview',
  inventory: 'Weekly Stock & Pipeline',
  kpis: 'KPI Ledger (K1–K20)',
  calculator: 'KPI Formula Engine',
  smt: 'SMT Review & Sign-Off',
};

export function AdminAccessModal({
  open,
  authToken,
  activePreviewRole,
  onChangePreviewRole,
  onClose,
  onNotify,
}: AdminAccessModalProps) {
  const [adminIsDefault, setAdminIsDefault] = useState(false);
  const [adminEnvLocked, setAdminEnvLocked] = useState(false);

  const [users, setUsers] = useState<RegisteredUserPublic[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userRoleFilter, setUserRoleFilter] = useState<'ALL' | Exclude<AppRoleId, 'admin'>>('ALL');

  // Register New User Form
  const [regDisplayName, setRegDisplayName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regDepartment, setRegDepartment] = useState('Inventory & Fulfillment');
  const [regRole, setRegRole] = useState<Exclude<AppRoleId, 'admin'>>('inventory_fulfillment');
  const [regLanding, setRegLanding] = useState<NavSection>('inventory');
  const [registering, setRegistering] = useState(false);

  // Per-user quick password reset input
  const [resetPasswordDrafts, setResetPasswordDrafts] = useState<Record<string, string>>({});
  const [copiedUserId, setCopiedUserId] = useState<string | null>(null);

  // Admin own password change
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [passwordStatus, setPasswordStatus] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !authToken) return;
    setActionError(null);
    setPasswordStatus(null);
    fetch('/api/auth/admin/access-rules', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        setAdminIsDefault(Boolean(data.adminIsDefault));
        setAdminEnvLocked(Boolean(data.adminEnvLocked));
        if (Array.isArray(data.users)) {
          setUsers(data.users);
        }
      })
      .catch(() => {
        // Ignore transient network failures
      });
  }, [open, authToken]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSelectPresetDepartment = (deptLabel: string) => {
    setRegDepartment(deptLabel);
    const match = ROLE_REGISTER_DEPARTMENT_PRESETS.find((p) => p.label === deptLabel);
    if (match) {
      setRegRole(match.defaultRole);
      setRegLanding(match.defaultLanding);
    }
  };

  const handleSelectRole = (nextRole: Exclude<AppRoleId, 'admin'>) => {
    setRegRole(nextRole);
    const allowed = ROLE_DEFINITIONS[nextRole].allowedSections;
    if (!allowed.includes(regLanding)) {
      setRegLanding(ROLE_DEFINITIONS[nextRole].defaultLanding);
    }
  };

  const handleRegisterUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      setActionError('Sign in with Administrator credentials to register users.');
      return;
    }
    setActionError(null);
    setRegistering(true);
    try {
      const res = await fetch('/api/auth/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          username: regUsername.trim().toLowerCase(),
          password: regPassword,
          displayName: regDisplayName.trim(),
          department: regDepartment.trim(),
          role: regRole,
          landingSection: regLanding,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setActionError(data?.error || 'Unable to register user account.');
        return;
      }
      if (Array.isArray(data.users)) setUsers(data.users);
      const createdName = regDisplayName.trim();
      const createdUsername = regUsername.trim().toLowerCase();
      setRegDisplayName('');
      setRegUsername('');
      setRegPassword('');
      onNotify(
        `Registered ${createdName} (username: ${createdUsername}) under ${ROLE_DEFINITIONS[regRole].shortLabel}.`
      );
    } finally {
      setRegistering(false);
    }
  };

  const handlePatchUser = async (
    user: RegisteredUserPublic,
    patch: Partial<{
      role: Exclude<AppRoleId, 'admin'>;
      landingSection: NavSection;
      active: boolean;
      newPassword: string;
    }>
  ) => {
    if (!authToken) return;
    setActionError(null);
    const res = await fetch(`/api/auth/admin/users/${encodeURIComponent(user.id)}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionError(data?.error || 'Unable to update registered user.');
      return;
    }
    if (Array.isArray(data.users)) setUsers(data.users);
    if (patch.newPassword) {
      setResetPasswordDrafts((prev) => ({ ...prev, [user.id]: '' }));
      onNotify(`Password updated for ${user.displayName} (${user.username}).`);
    } else {
      onNotify(`Updated access role settings for ${user.displayName}.`);
    }
  };

  const handleDeleteUser = async (user: RegisteredUserPublic) => {
    if (!authToken) return;
    setActionError(null);
    const res = await fetch(`/api/auth/admin/users/${encodeURIComponent(user.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}` },
    });
    const data = await res.json();
    if (!res.ok) {
      setActionError(data?.error || 'Unable to delete user.');
      return;
    }
    if (Array.isArray(data.users)) setUsers(data.users);
    onNotify(`Removed user account ${user.username}.`);
  };

  const handleCopyUserInvite = async (user: RegisteredUserPublic) => {
    const url = buildAppShortcutUrl(user.landingSection, user.role);
    const roleDef = ROLE_DEFINITIONS[user.role];
    const inviteText = `DKT Ethiopia Operations & Stock System\nUser: ${user.displayName} (${user.department})\nLogin Link: ${url}\nUsername: ${user.username}\nRole: ${roleDef.label}\nTarget Landing: ${SECTION_LABEL_MAP[user.landingSection]}\nScope: ${roleDef.scopeSummary}`;
    try {
      await navigator.clipboard.writeText(inviteText);
      setCopiedUserId(user.id);
      window.setTimeout(() => setCopiedUserId(null), 2000);
      onNotify(`Copied portal link & role guide for ${user.displayName}.`);
    } catch {
      setCopiedUserId(null);
    }
  };

  const handleUpdateAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      setActionError('Sign in with admin credentials to update the administrator password.');
      return;
    }
    setActionError(null);
    setPasswordStatus(null);
    const res = await fetch('/api/auth/admin/password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ currentPassword, newPassword }),
    });
    const data = await res.json();
    if (!res.ok) {
      setActionError(data?.error || 'Unable to update administrator password.');
      return;
    }
    setAdminIsDefault(false);
    setCurrentPassword('');
    setNewPassword('');
    setPasswordStatus('Administrator password updated and salted/hashed on server.');
    onNotify('Administrator password updated.');
  };

  const filteredUsers = users.filter((u) => {
    if (userRoleFilter !== 'ALL' && u.role !== userRoleFilter) return false;
    const q = userSearch.trim().toLowerCase();
    if (
      q &&
      !`${u.displayName} ${u.username} ${u.department} ${ROLE_DEFINITIONS[u.role]?.label ?? u.role}`
        .toLowerCase()
        .includes(q)
    ) {
      return false;
    }
    return true;
  });

  const selectedRoleDef = ROLE_DEFINITIONS[regRole];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-access-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-[#0F172A] text-white px-6 py-4 flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <UserCog className="w-5 h-5 text-sky-300" />
            <div>
              <p className="text-xs text-slate-300">
                Administrator User Registration &amp; Role Governance
              </p>
              <h2 id="admin-access-modal-title" className="font-display text-lg font-bold">
                Register Users, Assign Target Roles &amp; Preview Views
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close administrator access control"
            className="p-1.5 text-slate-300 hover:text-white rounded-md hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {actionError && (
            <div
              role="alert"
              className="border border-red-200 bg-red-50 text-[#991B1B] rounded-md px-3.5 py-2.5 font-medium"
            >
              {actionError}
            </div>
          )}

          {/* 1. Register New User Account (Admin-Only Credential Registration) */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-[#C81E24]" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Register New User Account (Replaces Google Login)
                </h3>
              </div>
              <span className="text-[11px] text-slate-500">
                Users sign in with Admin-issued Username &amp; Password
              </span>
            </div>

            <form
              onSubmit={handleRegisterUser}
              className="border border-slate-200 bg-slate-50/70 rounded-md p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Department / Function Preset
                  </label>
                  <select
                    value={regDepartment}
                    onChange={(e) => handleSelectPresetDepartment(e.target.value)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                  >
                    {ROLE_REGISTER_DEPARTMENT_PRESETS.map((preset) => (
                      <option key={preset.label} value={preset.label}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={regDisplayName}
                    onChange={(e) => setRegDisplayName(e.target.value)}
                    placeholder="e.g. Selamawit Tesfaye"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Assigned Role
                  </label>
                  <select
                    value={regRole}
                    onChange={(e) =>
                      handleSelectRole(e.target.value as Exclude<AppRoleId, 'admin'>)
                    }
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                  >
                    {TEAM_ROLE_ORDER.map((rId) => (
                      <option key={rId} value={rId}>
                        {ROLE_DEFINITIONS[rId].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Login Username
                  </label>
                  <input
                    type="text"
                    required
                    pattern="[a-zA-Z0-9._-]{2,40}"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="e.g. selam.reg"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white text-slate-900 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Initial Password (min 4 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Set login password"
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Target Landing Section
                  </label>
                  <select
                    value={regLanding}
                    onChange={(e) => setRegLanding(e.target.value as NavSection)}
                    className="w-full px-2.5 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                  >
                    {selectedRoleDef.allowedSections.map((sec) => (
                      <option key={sec} value={sec}>
                        {SECTION_LABEL_MAP[sec]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2 border-t border-slate-200">
                <p className="text-[11px] text-slate-600">
                  <strong>Role Responsibility:</strong> {selectedRoleDef.scopeSummary}
                </p>
                <button
                  type="submit"
                  disabled={registering}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] disabled:opacity-60 rounded-md cursor-pointer whitespace-nowrap shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  {registering ? 'Registering...' : 'Register User'}
                </button>
              </div>
            </form>
          </section>

          {/* 2. Registered Users & Role Matrix Directory */}
          <section className="space-y-3 pt-4 border-t border-slate-200">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-[#0E4D6B]" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Registered User Accounts ({users.filter((u) => u.active).length} Active / {users.length} Total)
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Filter users or department..."
                    className="pl-8 pr-2.5 py-1.5 text-[11px] border border-slate-300 rounded-md bg-white w-48"
                  />
                </div>
                <select
                  aria-label="Filter registered users by role"
                  value={userRoleFilter}
                  onChange={(e) =>
                    setUserRoleFilter(e.target.value as 'ALL' | Exclude<AppRoleId, 'admin'>)
                  }
                  className="px-2.5 py-1.5 text-[11px] border border-slate-300 rounded-md bg-white"
                >
                  <option value="ALL">All Roles</option>
                  {TEAM_ROLE_ORDER.map((rId) => (
                    <option key={rId} value={rId}>
                      {ROLE_DEFINITIONS[rId].shortLabel}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="border border-slate-200 rounded-md divide-y divide-slate-200">
              {filteredUsers.length === 0 ? (
                <div className="p-6 text-center text-slate-500">
                  No registered users match the current filter.
                </div>
              ) : (
                filteredUsers.map((user) => {
                  const roleDef = ROLE_DEFINITIONS[user.role];
                  const draftPass = resetPasswordDrafts[user.id] ?? '';
                  return (
                    <div key={user.id} className="p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">
                            {user.displayName}{' '}
                            <span className="font-mono text-[11px] text-slate-500">
                              @{user.username}
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {user.department} · Target: {SECTION_LABEL_MAP[user.landingSection]}
                            {roleDef?.permissions.hideOperationsKpis
                              ? ' · Weekly Stock & Pipeline Only (No Ops KPIs)'
                              : roleDef?.permissions.isReadOnly
                              ? ' · Read-Only All KPIs + Stock + Pipeline'
                              : ' · Read/Write Operational Access'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleCopyUserInvite(user)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-sm cursor-pointer whitespace-nowrap"
                          >
                            {copiedUserId === user.id ? (
                              <Check className="w-3 h-3 text-[#15803D]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            {copiedUserId === user.id ? 'Copied' : 'Copy Link'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handlePatchUser(user, { active: !user.active })
                            }
                            className={`px-2.5 py-1.5 text-[11px] font-semibold rounded-sm cursor-pointer whitespace-nowrap ${
                              user.active
                                ? 'bg-[#15803D] text-white hover:bg-[#166534]'
                                : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                            }`}
                          >
                            {user.active ? 'Active' : 'Disabled'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteUser(user)}
                            aria-label={`Delete user ${user.username}`}
                            className="p-1.5 text-slate-400 hover:text-[#C81E24] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <div className="sm:col-span-5">
                          <select
                            aria-label={`Role for ${user.displayName}`}
                            value={user.role}
                            onChange={(e) => {
                              const nextRole = e.target.value as Exclude<AppRoleId, 'admin'>;
                              void handlePatchUser(user, {
                                role: nextRole,
                                landingSection: ROLE_DEFINITIONS[nextRole].defaultLanding,
                              });
                            }}
                            className="w-full px-2.5 py-1.5 text-[11px] border border-slate-300 rounded-sm bg-white text-slate-800"
                          >
                            {TEAM_ROLE_ORDER.map((rId) => (
                              <option key={rId} value={rId}>
                                {ROLE_DEFINITIONS[rId].label}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-3">
                          <select
                            aria-label={`Target landing section for ${user.displayName}`}
                            value={user.landingSection}
                            onChange={(e) =>
                              void handlePatchUser(user, {
                                landingSection: e.target.value as NavSection,
                              })
                            }
                            className="w-full px-2.5 py-1.5 text-[11px] border border-slate-300 rounded-sm bg-white text-slate-800"
                          >
                            {ROLE_DEFINITIONS[user.role].allowedSections.map((sec) => (
                              <option key={sec} value={sec}>
                                Target: {SECTION_LABEL_MAP[sec]}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="sm:col-span-4 flex gap-1.5">
                          <input
                            type="password"
                            value={draftPass}
                            onChange={(e) =>
                              setResetPasswordDrafts((prev) => ({
                                ...prev,
                                [user.id]: e.target.value,
                              }))
                            }
                            placeholder="Reset password (min 4)..."
                            aria-label={`Reset password for ${user.username}`}
                            className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] border border-slate-300 rounded-sm bg-white"
                          />
                          <button
                            type="button"
                            disabled={draftPass.trim().length < 4}
                            onClick={() =>
                              void handlePatchUser(user, { newPassword: draftPass.trim() })
                            }
                            className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] disabled:opacity-50 rounded-sm cursor-pointer shrink-0"
                          >
                            Set
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </section>

          {/* 3. Live Role Preview Switcher */}
          <section className="space-y-2.5 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-[#0E4D6B]" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Preview Dashboard as Role
                </h3>
              </div>
              {activePreviewRole && (
                <button
                  type="button"
                  onClick={() => {
                    onChangePreviewRole(null);
                    onClose();
                  }}
                  className="font-semibold text-[#C81E24] hover:underline cursor-pointer"
                >
                  Reset to Full Admin View
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  onChangePreviewRole(null);
                  onClose();
                }}
                className={`p-3 rounded-md border text-left cursor-pointer ${
                  activePreviewRole === null
                    ? 'border-[#0E4D6B] bg-[#0E4D6B]/10 font-semibold'
                    : 'border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span className="block text-slate-900">Administrator (All Apps)</span>
                <span className="text-[11px] text-slate-500">Full Read/Write Control</span>
              </button>
              {TEAM_ROLE_ORDER.map((rId) => {
                const def = ROLE_DEFINITIONS[rId];
                const isActive = activePreviewRole === rId;
                return (
                  <button
                    key={rId}
                    type="button"
                    onClick={() => {
                      onChangePreviewRole(rId);
                      onClose();
                    }}
                    className={`p-3 rounded-md border text-left cursor-pointer ${
                      isActive
                        ? 'border-[#0E4D6B] bg-[#0E4D6B]/10 font-semibold'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span className="block text-slate-900">{def.label}</span>
                    <span className="text-[11px] text-slate-500">
                      Landing: {SECTION_LABEL_MAP[def.defaultLanding]}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4. Administrator Password Management */}
          <section className="space-y-3 pt-4 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#C81E24]" />
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Administrator Password (username: admin)
                </h3>
              </div>
              {adminIsDefault && !adminEnvLocked && (
                <span className="font-mono text-[11px] font-semibold text-[#B45309]">
                  Default administrator passcode active
                </span>
              )}
            </div>

            {adminEnvLocked ? (
              <p className="text-slate-600 bg-slate-50 border border-slate-200 rounded-md p-3">
                Administrator password is locked to the server environment variable <code>ADMIN_PASSCODE</code>.
              </p>
            ) : (
              <form onSubmit={handleUpdateAdminPassword} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Current password"
                  className="px-3 py-2 border border-slate-300 rounded-md"
                />
                <input
                  type="password"
                  required
                  minLength={4}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New admin password (min 4 chars)"
                  className="px-3 py-2 border border-slate-300 rounded-md"
                />
                <button
                  type="submit"
                  className="px-4 py-2 font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md cursor-pointer whitespace-nowrap"
                >
                  Update Admin Password
                </button>
              </form>
            )}
            {passwordStatus && (
              <p className="text-xs font-semibold text-[#15803D]">{passwordStatus}</p>
            )}
          </section>
        </div>

        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
