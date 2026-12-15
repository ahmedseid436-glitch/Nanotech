import { useEffect, useState } from 'react';
import { Check, Copy, Download, Link2, X } from 'lucide-react';
import type { AppRoleId, NavSection } from '../types/dashboard';
import {
  buildAppShortcutUrl,
  downloadDesktopShortcutFile,
} from './LoginPage';

interface AppShortcutModalProps {
  open: boolean;
  activeSection: NavSection;
  activeRole?: AppRoleId;
  allowedSections?: NavSection[];
  onClose: () => void;
}

const SECTION_LABELS: Record<NavSection, string> = {
  overview: 'Executive Overview',
  inventory: 'Inventory & Stockout Rate',
  kpis: 'KPI Ledger (K1–K20)',
  calculator: 'KPI Formula Engine',
  smt: 'SMT Review & Sign-Off (Read-Only)',
};

export function AppShortcutModal({
  open,
  activeSection,
  activeRole,
  allowedSections,
  onClose,
}: AppShortcutModalProps) {
  const availableSections =
    allowedSections && allowedSections.length > 0
      ? allowedSections
      : (Object.keys(SECTION_LABELS) as NavSection[]);

  const [targetSection, setTargetSection] = useState<NavSection>(activeSection);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setTargetSection(activeSection);
  }, [activeSection, open]);

  if (!open) return null;

  const shortcutUrl = buildAppShortcutUrl(targetSection, activeRole);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shortcutUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-shortcut-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-lg overflow-hidden">
        <div className="bg-[#0E4D6B] text-white px-5 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4" />
            <h2 id="app-shortcut-modal-title" className="font-display text-base font-bold">
              App Shortcut Link &amp; Quick Access
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close app shortcut dialog"
            className="p-1 text-sky-100 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          <p className="text-slate-600 leading-relaxed">
            Create a direct link to open the DKT Ethiopia Operations Dashboard at a specific section or download a desktop shortcut file.
          </p>

          <div className="space-y-1.5">
            <label htmlFor="modal-shortcut-section" className="block font-semibold text-slate-700">
              Destination Section
            </label>
            <select
              id="modal-shortcut-section"
              value={targetSection}
              onChange={(e) => setTargetSection(e.target.value as NavSection)}
              className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
            >
              {availableSections.map((key) => (
                <option key={key} value={key}>
                  {SECTION_LABELS[key]}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="modal-shortcut-url" className="block font-semibold text-slate-700">
              Shortcut Link URL
            </label>
            <input
              id="modal-shortcut-url"
              type="text"
              readOnly
              value={shortcutUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="w-full px-3 py-2 font-mono text-[11px] border border-slate-300 rounded-md bg-slate-50 text-slate-800"
            />
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() =>
                downloadDesktopShortcutFile(
                  shortcutUrl,
                  `DKT_Ethiopia_${targetSection}`
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-[#0E4D6B]" />
              <span>Download Shortcut (.url)</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Shortcut Link'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
