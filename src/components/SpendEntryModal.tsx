import { useEffect, useState } from 'react';
import { Download, Plus, Trash2, Upload, X } from 'lucide-react';
import type { MonthlySpendPoint } from '../types/dashboard';
import { exportMonthlySpendCsv, parseMonthlySpendCsv } from '../utils/analytics';

interface SpendEntryModalProps {
  open: boolean;
  spendSeries: MonthlySpendPoint[];
  onClose: () => void;
  onSaveSeries: (nextSeries: MonthlySpendPoint[], summaryMessage: string) => void;
}

const MONTH_SUGGESTIONS = [
  'Jan 2026',
  'Feb 2026',
  'Mar 2026',
  'Apr 2026',
  'May 2026',
  'Jun 2026',
  'Jul 2026',
  'Aug 2026',
  'Sep 2026',
  'Oct 2026',
  'Nov 2026',
  'Dec 2026',
];

export function SpendEntryModal({
  open,
  spendSeries,
  onClose,
  onSaveSeries,
}: SpendEntryModalProps) {
  const [month, setMonth] = useState('Nov 2026');
  const [procurementUsd, setProcurementUsd] = useState('');
  const [operationalUsd, setOperationalUsd] = useState('');
  const [budgetCapUsd, setBudgetCapUsd] = useState('');
  const [sourceRef, setSourceRef] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    const nextSuggested =
      MONTH_SUGGESTIONS.find(
        (m) => !spendSeries.some((s) => s.month.toLowerCase() === m.toLowerCase())
      ) ?? 'Dec 2026';
    setMonth(nextSuggested);
    setProcurementUsd('');
    setOperationalUsd('');
    setBudgetCapUsd('');
    setSourceRef('');
  }, [open, spendSeries]);

  if (!open) return null;

  const handleEditExisting = (pt: MonthlySpendPoint) => {
    setMonth(pt.month);
    setProcurementUsd(String(pt.procurementSpendUsd));
    setOperationalUsd(String(pt.operationalSpendUsd));
    setBudgetCapUsd(String(pt.budgetCapUsd));
    setSourceRef(pt.sourceRef ?? '');
    setError(null);
  };

  const handleSaveEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanMonth = month.trim();
    const procNum = Number(procurementUsd);
    const opsNum = Number(operationalUsd);
    const capNum = budgetCapUsd.trim() ? Number(budgetCapUsd) : procNum + opsNum;

    if (!cleanMonth) {
      setError('Enter a reporting month (e.g., Nov 2026).');
      return;
    }
    if (!Number.isFinite(procNum) || procNum < 0 || !Number.isFinite(opsNum) || opsNum < 0) {
      setError('Procurement and Operational spend amounts must be non-negative USD numbers.');
      return;
    }
    if (!Number.isFinite(capNum) || capNum < 0) {
      setError('Budget cap must be a valid non-negative USD number.');
      return;
    }
    if (!sourceRef.trim()) {
      setError('Specify a verifiable finance or SAP B1 cost center source reference.');
      return;
    }

    const entry: MonthlySpendPoint = {
      month: cleanMonth,
      procurementSpendUsd: Math.round(procNum),
      operationalSpendUsd: Math.round(opsNum),
      budgetCapUsd: Math.round(capNum),
      sourceRef: sourceRef.trim(),
    };

    const idx = spendSeries.findIndex((s) => s.month.toLowerCase() === cleanMonth.toLowerCase());
    const nextSeries =
      idx >= 0
        ? spendSeries.map((s, i) => (i === idx ? entry : s))
        : [...spendSeries, entry];

    onSaveSeries(
      nextSeries,
      `${idx >= 0 ? 'Updated' : 'Logged'} ${cleanMonth} spend ($${(
        entry.procurementSpendUsd + entry.operationalSpendUsd
      ).toLocaleString()}) from ${entry.sourceRef}.`
    );
    setProcurementUsd('');
    setOperationalUsd('');
    setBudgetCapUsd('');
    setSourceRef('');
    setError(null);
  };

  const handleDeleteMonth = (targetMonth: string) => {
    const nextSeries = spendSeries.filter((s) => s.month !== targetMonth);
    onSaveSeries(nextSeries, `Removed monthly spend entry for ${targetMonth}.`);
  };

  const handleDownloadCsv = () => {
    const csv = exportMonthlySpendCsv(spendSeries);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'DKT_Ethiopia_Monthly_Spend_2026.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const res = parseMonthlySpendCsv(text, spendSeries);
      if (res.errors.length > 0) {
        setError(res.errors[0]);
        return;
      }
      onSaveSeries(
        res.nextPoints,
        `Imported monthly spend CSV (${res.addedCount} added, ${res.updatedCount} updated).`
      );
      setError(null);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spend-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="bg-[#0E4D6B] text-white px-5 py-4 flex items-center justify-between gap-4">
          <div>
            <h2 id="spend-modal-title" className="font-display text-base font-bold">
              Monthly Procurement &amp; Operational Spend Ledger
            </h2>
            <p className="text-xs text-sky-100/90 mt-0.5">
              Enter verified monthly USD disbursements &amp; budget caps with Finance / SAP B1 citations
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close spend ledger modal"
            className="p-1 text-sky-100 hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5 text-xs">
          {/* Form */}
          <form onSubmit={handleSaveEntry} className="space-y-3 bg-slate-50 border border-slate-200 rounded-md p-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="spend-month" className="block font-semibold text-slate-700 mb-1">
                  Month
                </label>
                <input
                  id="spend-month"
                  list="spend-month-suggestions"
                  type="text"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  placeholder="e.g. Nov 2026"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                />
                <datalist id="spend-month-suggestions">
                  {MONTH_SUGGESTIONS.map((m) => (
                    <option key={m} value={m} />
                  ))}
                </datalist>
              </div>
              <div>
                <label htmlFor="spend-proc" className="block font-semibold text-slate-700 mb-1">
                  Procurement Spend (USD)
                </label>
                <input
                  id="spend-proc"
                  type="number"
                  min={0}
                  step="100"
                  value={procurementUsd}
                  onChange={(e) => setProcurementUsd(e.target.value)}
                  placeholder="e.g. 285000"
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-300 rounded-md bg-white text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="spend-ops" className="block font-semibold text-slate-700 mb-1">
                  Operational Spend (USD)
                </label>
                <input
                  id="spend-ops"
                  type="number"
                  min={0}
                  step="100"
                  value={operationalUsd}
                  onChange={(e) => setOperationalUsd(e.target.value)}
                  placeholder="e.g. 64000"
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-300 rounded-md bg-white text-slate-900"
                />
              </div>
              <div>
                <label htmlFor="spend-cap" className="block font-semibold text-slate-700 mb-1">
                  Budget Cap (USD)
                </label>
                <input
                  id="spend-cap"
                  type="number"
                  min={0}
                  step="100"
                  value={budgetCapUsd}
                  onChange={(e) => setBudgetCapUsd(e.target.value)}
                  placeholder="e.g. 380000"
                  className="w-full px-3 py-2 font-mono tabular-nums border border-slate-300 rounded-md bg-white text-slate-900"
                />
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end gap-3">
              <div className="flex-1">
                <label htmlFor="spend-source" className="block font-semibold text-slate-700 mb-1">
                  Verified Source Reference (Required)
                </label>
                <input
                  id="spend-source"
                  type="text"
                  value={sourceRef}
                  onChange={(e) => setSourceRef(e.target.value)}
                  placeholder="e.g. SAP B1 Cost Center Report / Finance GL Nov-26"
                  className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
                />
              </div>
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Save Month
              </button>
            </div>

            {error && <p className="text-[#B91C1C] font-medium">{error}</p>}
          </form>

          {/* CSV Import / Export Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200">
            <p className="font-semibold text-slate-800">
              Logged Monthly Spend Periods ({spendSeries.length})
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer whitespace-nowrap">
                <Upload className="w-3.5 h-3.5 text-[#0E4D6B]" />
                <span>Import Spend CSV</span>
                <input type="file" accept=".csv,text/csv" onChange={handleCsvFile} className="hidden" />
              </label>
              <button
                type="button"
                onClick={handleDownloadCsv}
                disabled={spendSeries.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 disabled:opacity-40 rounded-md cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5 text-[#0E4D6B]" />
                <span>Export CSV</span>
              </button>
            </div>
          </div>

          {/* Existing Entries Table */}
          {spendSeries.length === 0 ? (
            <p className="text-slate-500 text-center py-6">
              No monthly spend entries logged yet. Add your first verified month above or import a CSV sheet.
            </p>
          ) : (
            <div className="overflow-x-auto border border-slate-200 rounded-md">
              <table className="w-full text-left border-collapse">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 font-semibold">Month</th>
                    <th className="py-2 px-3 font-semibold text-right">Procurement</th>
                    <th className="py-2 px-3 font-semibold text-right">Operational</th>
                    <th className="py-2 px-3 font-semibold text-right">Budget Cap</th>
                    <th className="py-2 px-3 font-semibold">Source</th>
                    <th className="py-2 px-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                  {spendSeries.map((pt) => (
                    <tr key={pt.month} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-semibold text-slate-900">{pt.month}</td>
                      <td className="py-2 px-3 text-right text-[#0E4D6B]">
                        ${pt.procurementSpendUsd.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right text-[#C81E24]">
                        ${pt.operationalSpendUsd.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700">
                        ${pt.budgetCapUsd.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 font-sans text-slate-600 max-w-[180px] truncate">
                        {pt.sourceRef || '—'}
                      </td>
                      <td className="py-2 px-3 text-right font-sans">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleEditExisting(pt)}
                            className="text-[#0E4D6B] font-semibold hover:underline cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteMonth(pt.month)}
                            aria-label={`Delete ${pt.month} spend entry`}
                            className="text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
