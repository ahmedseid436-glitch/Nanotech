import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type { RegionalStockBalance, StockSku } from '../types/dashboard';
import {
  STANDARD_HUB_BRANCHES,
  createDefaultRegions,
  recomputeSkuMetrics,
  slugifySkuId,
} from '../utils/inventoryDataIo';
import { getSkuStockoutStats } from '../utils/analytics';
import { StatusText } from './StatusText';

interface StockItemEditorModalProps {
  open: boolean;
  skus: StockSku[];
  initialSkuId: string | null; // null = add new SKU mode
  onClose: () => void;
  onSave: (sku: StockSku, isNew: boolean) => void;
}

export function StockItemEditorModal({
  open,
  skus,
  initialSkuId,
  onClose,
  onSave,
}: StockItemEditorModalProps) {
  const [mode, setMode] = useState<'edit' | 'add'>(initialSkuId ? 'edit' : 'add');
  const [selectedExistingId, setSelectedExistingId] = useState<string>(
    initialSkuId ?? skus[0]?.id ?? ''
  );

  const [name, setName] = useState('');
  const [shortName, setShortName] = useState('');
  const [abcClass, setAbcClass] = useState<'A' | 'B' | 'C'>('A');
  const [unitLabel, setUnitLabel] = useState('Pcs');
  const [orderCode, setOrderCode] = useState('');
  const [pipelineUnits, setPipelineUnits] = useState<number>(0);
  const [expiryAlertsCount, setExpiryAlertsCount] = useState<number>(0);
  const [flaggedBatch, setFlaggedBatch] = useState('');
  const [actionNote, setActionNote] = useState('');
  const [regions, setRegions] = useState<RegionalStockBalance[]>(() =>
    createDefaultRegions(50000, 10000)
  );
  const [formError, setFormError] = useState<string | null>(null);

  const hydrateFromSku = (sku: StockSku) => {
    setName(sku.name);
    setShortName(sku.shortName);
    setAbcClass(sku.abcClass);
    setUnitLabel(sku.unitLabel);
    setOrderCode(sku.orderCode ?? '');
    setPipelineUnits(sku.pipelineUnits);
    setExpiryAlertsCount(sku.expiryAlertsCount);
    setFlaggedBatch(sku.flaggedBatch ?? '');
    setActionNote(sku.actionNote);
    if (sku.regions.length > 0) {
      setRegions(sku.regions.map((r) => ({ ...r })));
    } else {
      setRegions(createDefaultRegions(sku.nationalSohUnits, sku.amcUnits));
    }
  };

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (initialSkuId) {
      const target = skus.find((s) => s.id === initialSkuId) ?? skus[0];
      if (target) {
        setMode('edit');
        setSelectedExistingId(target.id);
        hydrateFromSku(target);
        return;
      }
    }
    setMode('add');
    setName('');
    setShortName('');
    setAbcClass('A');
    setUnitLabel('Pcs');
    setOrderCode('');
    setPipelineUnits(0);
    setExpiryAlertsCount(0);
    setFlaggedBatch('');
    setActionNote('');
    setRegions(createDefaultRegions(50000, 10000));
  }, [open, initialSkuId, skus]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const liveSku = useMemo(() => {
    const baseId =
      mode === 'edit' ? selectedExistingId : slugifySkuId(name || 'new-sku');
    return recomputeSkuMetrics(
      {
        id: baseId,
        name: name.trim() || 'New Stock Item',
        shortName: shortName.trim() || name.trim().slice(0, 16) || 'New SKU',
        abcClass,
        unitLabel: unitLabel.trim() || 'Units',
        orderCode: orderCode.trim() || undefined,
        nationalSohUnits: 0,
        amcUnits: 1,
        nationalMos: 0,
        pipelineUnits,
        pipelineMos: 0,
        totalMos: 0,
        riskLevel: 'Watch',
        expiryAlertsCount,
        flaggedBatch: flaggedBatch.trim() || undefined,
        actionNote:
          actionNote.trim() || 'Weekly stock status updated in dashboard.',
        regions,
      },
      { deriveTotalsFromRegions: true }
    );
  }, [
    mode,
    selectedExistingId,
    name,
    shortName,
    abcClass,
    unitLabel,
    orderCode,
    pipelineUnits,
    expiryAlertsCount,
    flaggedBatch,
    actionNote,
    regions,
  ]);

  const liveStats = useMemo(() => getSkuStockoutStats(liveSku), [liveSku]);

  if (!open) return null;

  const handleModeSwitch = (nextMode: 'edit' | 'add') => {
    setMode(nextMode);
    setFormError(null);
    if (nextMode === 'edit') {
      const target = skus.find((s) => s.id === selectedExistingId) ?? skus[0];
      if (target) {
        setSelectedExistingId(target.id);
        hydrateFromSku(target);
      }
    } else {
      setName('');
      setShortName('');
      setAbcClass('A');
      setUnitLabel('Pcs');
      setOrderCode('');
      setPipelineUnits(0);
      setExpiryAlertsCount(0);
      setFlaggedBatch('');
      setActionNote('');
      setRegions(createDefaultRegions(40000, 8000));
    }
  };

  const handleSelectExisting = (id: string) => {
    setSelectedExistingId(id);
    const target = skus.find((s) => s.id === id);
    if (target) hydrateFromSku(target);
  };

  const handleBranchChange = (
    idx: number,
    field: 'sohUnits' | 'monthlyDemand',
    value: number
  ) => {
    const clean = Math.max(0, Math.round(Number.isFinite(value) ? value : 0));
    setRegions((prev) =>
      prev.map((reg, i) => (i === idx ? { ...reg, [field]: clean } : reg))
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError('Please enter the stock item name.');
      return;
    }
    if (liveSku.amcUnits <= 0) {
      setFormError('Total Monthly AMC must be greater than 0 across hubs.');
      return;
    }

    if (mode === 'add' && skus.some((s) => s.id === liveSku.id)) {
      const uniqueSku: StockSku = {
        ...liveSku,
        id: `${liveSku.id}-${Date.now().toString().slice(-4)}`,
      };
      onSave(uniqueSku, true);
    } else {
      onSave(liveSku, mode === 'add');
    }
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stock-editor-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-lg w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Weekly Stock Balance Editor · DKT Central Warehouse &amp; 8 Regional Branches (incl. Dessie)
            </p>
            <h2 id="stock-editor-modal-title" className="font-display text-lg font-bold text-slate-900 mt-0.5">
              {mode === 'add' ? 'Add New Stock Item (SKU)' : `Update Stock Status: ${liveSku.name}`}
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="inline-flex items-center p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => handleModeSwitch('edit')}
                className={`px-3 py-1 text-xs font-semibold rounded-sm cursor-pointer whitespace-nowrap ${
                  mode === 'edit' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Update Existing
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('add')}
                className={`px-3 py-1 text-xs font-semibold rounded-sm cursor-pointer whitespace-nowrap ${
                  mode === 'add' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                Add New Item
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close stock item editor"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {mode === 'edit' && (
            <div>
              <label htmlFor="select-existing-sku" className="block text-xs font-semibold text-slate-700 mb-1">
                Select Stock Item to Update
              </label>
              <select
                id="select-existing-sku"
                value={selectedExistingId}
                onChange={(e) => handleSelectExisting(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white text-slate-900 font-medium"
              >
                {skus.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.nationalMos.toFixed(2)}m SOH · {s.riskLevel})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Live Computed Telemetry Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-slate-50 border border-slate-200 rounded-md p-3.5 text-xs">
            <div>
              <span className="text-slate-500 block">National SOH</span>
              <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                {liveSku.nationalSohUnits.toLocaleString()} {liveSku.unitLabel}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">National MOS</span>
              <span className="font-mono tabular-nums font-bold text-slate-900 text-sm">
                {liveSku.nationalMos.toFixed(2)} mo
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Post-Pipeline MOS</span>
              <span className="font-mono tabular-nums font-bold text-[#0E4D6B] text-sm">
                {liveSku.totalMos.toFixed(2)} mo
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Stockout Rate</span>
              <span
                className={`font-mono tabular-nums font-bold text-sm ${
                  liveStats.stockoutRatePct > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {liveStats.stockoutRatePct.toFixed(1)}% ({liveStats.stockedOutBranches}/{liveStats.totalBranches})
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Risk Status</span>
              <StatusText status={liveSku.riskLevel} className="text-sm" />
            </div>
          </div>

          {/* Core SKU Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-xs">
            <div className="sm:col-span-2">
              <label htmlFor="sku-name-input" className="block font-semibold text-slate-700 mb-1">
                Product / SKU Name
              </label>
              <input
                id="sku-name-input"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. LEMLEM ORS ORANGE"
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="sku-short-input" className="block font-semibold text-slate-700 mb-1">
                Chart Short Label
              </label>
              <input
                id="sku-short-input"
                type="text"
                value={shortName}
                onChange={(e) => setShortName(e.target.value)}
                placeholder="e.g. LEMLEM ORS"
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="sku-abc-select" className="block font-semibold text-slate-700 mb-1">
                ABC Class
              </label>
              <select
                id="sku-abc-select"
                value={abcClass}
                onChange={(e) => setAbcClass(e.target.value as 'A' | 'B' | 'C')}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                <option value="A">Class A (Essential)</option>
                <option value="B">Class B</option>
                <option value="C">Class C</option>
              </select>
            </div>

            <div>
              <label htmlFor="sku-unit-input" className="block font-semibold text-slate-700 mb-1">
                Unit of Measure
              </label>
              <input
                id="sku-unit-input"
                type="text"
                value={unitLabel}
                onChange={(e) => setUnitLabel(e.target.value)}
                placeholder="Pcs / Cycles / Sachets"
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="sku-pipeline-input" className="block font-semibold text-slate-700 mb-1">
                Incoming Pipeline Units
              </label>
              <input
                id="sku-pipeline-input"
                type="number"
                min={0}
                value={pipelineUnits}
                onChange={(e) => setPipelineUnits(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="sku-order-code" className="block font-semibold text-slate-700 mb-1">
                Linked Order Code (Optional)
              </label>
              <input
                id="sku-order-code"
                type="text"
                value={orderCode}
                onChange={(e) => setOrderCode(e.target.value)}
                placeholder="e.g. ORD-04"
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="sku-expiry-input" className="block font-semibold text-slate-700 mb-1">
                Expiry Alerts Count
              </label>
              <input
                id="sku-expiry-input"
                type="number"
                min={0}
                value={expiryAlertsCount}
                onChange={(e) => setExpiryAlertsCount(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="sku-batch-input" className="block font-semibold text-slate-700 mb-1">
                Flagged Batch (Optional)
              </label>
              <input
                id="sku-batch-input"
                type="text"
                value={flaggedBatch}
                onChange={(e) => setFlaggedBatch(e.target.value)}
                placeholder="e.g. Batch #SK-2409"
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>

            <div className="sm:col-span-3">
              <label htmlFor="sku-action-note" className="block font-semibold text-slate-700 mb-1">
                Weekly Operational Action Note
              </label>
              <input
                id="sku-action-note"
                type="text"
                value={actionNote}
                onChange={(e) => setActionNote(e.target.value)}
                placeholder="Recommended allocation, FEFO split, or port clearance priority..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>
          </div>

          {/* 8-Hub Regional Stock Balance Grid */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-bold text-slate-900">
                Hub &amp; Regional Branch Balances (Auto-calculates National SOH, AMC &amp; Stockout Rate)
              </h3>
              <span className="font-mono text-[11px] text-slate-500">
                Total AMC: {liveSku.amcUnits.toLocaleString()} {liveSku.unitLabel}/mo
              </span>
            </div>
            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2">Hub / Branch</th>
                    <th className="text-right font-semibold px-3 py-2">SOH ({liveSku.unitLabel})</th>
                    <th className="text-right font-semibold px-3 py-2">Monthly AMC</th>
                    <th className="text-right font-semibold px-3 py-2">MOS</th>
                    <th className="text-left font-semibold px-3 py-2">Branch Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {liveSku.regions.map((reg, idx) => (
                    <tr key={reg.branch} className={reg.sohUnits === 0 ? 'bg-red-50/40' : ''}>
                      <td className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">
                        {reg.branch}
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <input
                          type="number"
                          min={0}
                          aria-label={`${reg.branch} SOH`}
                          value={regions[idx]?.sohUnits ?? 0}
                          onChange={(e) =>
                            handleBranchChange(idx, 'sohUnits', Number(e.target.value))
                          }
                          className="w-28 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded-sm bg-white text-slate-900"
                        />
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        <input
                          type="number"
                          min={1}
                          aria-label={`${reg.branch} Monthly AMC`}
                          value={regions[idx]?.monthlyDemand ?? 0}
                          onChange={(e) =>
                            handleBranchChange(idx, 'monthlyDemand', Number(e.target.value))
                          }
                          className="w-28 px-2 py-1 text-right font-mono tabular-nums border border-slate-300 rounded-sm bg-white text-slate-900"
                        />
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {reg.mos.toFixed(2)}m
                      </td>
                      <td className="px-3 py-2">
                        <StatusText status={reg.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {formError && (
            <p role="alert" className="text-xs font-medium text-[#B91C1C]">
              {formError}
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-4 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md cursor-pointer whitespace-nowrap"
          >
            {mode === 'add' ? 'Add Stock Item to Dashboard' : 'Save Stock Status Update'}
          </button>
        </div>
      </form>
    </div>
  );
}
