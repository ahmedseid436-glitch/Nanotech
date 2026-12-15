import { useEffect, useState } from 'react';
import { BookOpen, Check, CheckCircle2, Clock, Copy, KeyRound, Layers, X } from 'lucide-react';
import { INITIAL_SMT_ROSTER } from '../data/dktData';
import { buildAppShortcutUrl } from './LoginPage';

interface OrientationGuideModalProps {
  open: boolean;
  onClose: () => void;
}

export function OrientationGuideModal({ open, onClose }: OrientationGuideModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const smtUrl = buildAppShortcutUrl('smt', 'smt_readonly');

  const handleCopySmtLink = async () => {
    try {
      await navigator.clipboard.writeText(smtUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="orientation-guide-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-[#0E4D6B] text-white px-6 py-4 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-sky-200 shrink-0" />
            <div>
              <p className="text-xs text-sky-100">
                DKT Ethiopia · Senior Management Team Onboarding · 48-Hour Validation Window
              </p>
              <h2 id="orientation-guide-title" className="font-display text-lg font-bold">
                Hands-On SMT Dashboard Orientation Guide
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close orientation guide"
            className="p-1.5 text-sky-100 hover:text-white rounded-md hover:bg-white/10 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1 text-xs">
          {/* 3-Step Walkthrough */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
            <div className="border border-slate-200 rounded-md p-4 space-y-2 bg-slate-50/60">
              <div className="flex items-center gap-2 text-[#C81E24] font-bold">
                <KeyRound className="w-4 h-4 shrink-0" />
                <span>1. How to Log In</span>
              </div>
              <p className="text-slate-700 leading-relaxed">
                Open the portal link and sign in via <strong>Account Login</strong> using your assigned SMT username (e.g., <code className="font-mono text-slate-900">aditya</code>, <code className="font-mono text-slate-900">joe</code>, <code className="font-mono text-slate-900">cd</code>, <code className="font-mono text-slate-900">dcd</code>, <code className="font-mono text-slate-900">ops</code>, <code className="font-mono text-slate-900">sales</code>, <code className="font-mono text-slate-900">marketing</code>, <code className="font-mono text-slate-900">programs</code>) or <strong>Google SSO</strong>.
              </p>
            </div>

            <div className="border border-slate-200 rounded-md p-4 space-y-2 bg-slate-50/60">
              <div className="flex items-center gap-2 text-[#0E4D6B] font-bold">
                <Layers className="w-4 h-4 shrink-0" />
                <span>2. Navigate &amp; Inspect</span>
              </div>
              <p className="text-slate-700 leading-relaxed">
                Click any <strong>KPI card</strong> in Executive Overview or KPI Ledger to inspect <strong>2026 historical data points</strong> and <strong>Q1–Q4 2027 quarterly forecasts</strong>. Click any SKU in Inventory to check all <strong>9 hubs (incl. Dessie)</strong>.
              </p>
            </div>

            <div className="border border-slate-200 rounded-md p-4 space-y-2 bg-slate-50/60">
              <div className="flex items-center gap-2 text-[#15803D] font-bold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>3. 48-Hour Validation</span>
              </div>
              <p className="text-slate-700 leading-relaxed">
                Function leads and Operations must verify YTD 2026 actuals within <strong>2 days</strong> using authoritative sources (SAP B1, EFDA dossiers, Stock Monitoring Sheet) and attach the source citation on every KPI update.
              </p>
            </div>
          </div>

          {/* SMT Access & Priority Schedule Table */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  SMT Rollout &amp; Priority Access Roster
                </h3>
                <p className="text-[11px] text-slate-500">
                  Immediate access active for Aditya &amp; Joe · Full SMT rollout governed in Administrator Access Control
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold text-[#B45309]">
                <Clock className="w-3.5 h-3.5" />
                48h Data Validation SLA
              </span>
            </div>

            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2">SMT Member / Role</th>
                    <th className="text-left font-semibold px-3 py-2">Username</th>
                    <th className="text-left font-semibold px-3 py-2">Rollout Wave</th>
                    <th className="text-left font-semibold px-3 py-2">Scope &amp; Focus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {INITIAL_SMT_ROSTER.map((m) => (
                    <tr key={m.id}>
                      <td className="px-3 py-2 font-semibold text-slate-900">{m.name}</td>
                      <td className="px-3 py-2 font-mono text-[#0E4D6B]">{m.username}</td>
                      <td className="px-3 py-2 font-mono">
                        {m.priority === 'Immediate' ? (
                          <span className="text-[#15803D] font-semibold">Immediate · Active</span>
                        ) : (
                          <span className="text-slate-600">Standard Rollout</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-slate-600">{m.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Direct Link Share Bar */}
          <div className="border border-slate-200 rounded-md p-3.5 bg-slate-50 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">Direct SMT Read-Only Portal Link</p>
              <p className="font-mono text-[11px] text-slate-500 truncate">{smtUrl}</p>
            </div>
            <button
              type="button"
              onClick={handleCopySmtLink}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'SMT Link Copied' : 'Copy SMT Portal Link'}
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md cursor-pointer"
          >
            Got It
          </button>
        </div>
      </div>
    </div>
  );
}
