import { useEffect, useMemo, useState } from 'react';
import { X } from 'lucide-react';
import type {
  ProcurementOrder,
  ShipmentStageIndex,
  StockSku,
} from '../types/dashboard';
import { SHIPMENT_STAGES, round2 } from '../utils/analytics';
import { getNextOrderCode } from '../utils/inventoryDataIo';

interface ShipmentOrderEditorModalProps {
  open: boolean;
  orders: ProcurementOrder[];
  skus: StockSku[];
  initialOrderCode: string | null; // null = add new shipment mode
  onClose: () => void;
  onSave: (order: ProcurementOrder, isNew: boolean) => void;
}

const DEFAULT_STAGE_STATUS: Record<ShipmentStageIndex, string> = {
  0: 'Planned · Awaiting Finance LC',
  1: 'PO Issued · Pre-Shipment',
  2: 'In Transit / Pre-Port Clearance',
  3: 'Goods Arrived at Port',
  4: 'Arriving to DKT Central WH',
  5: 'Received at DKT Central WH (GRN Posted)',
};

export function ShipmentOrderEditorModal({
  open,
  orders,
  skus,
  initialOrderCode,
  onClose,
  onSave,
}: ShipmentOrderEditorModalProps) {
  const [mode, setMode] = useState<'edit' | 'add'>(initialOrderCode ? 'edit' : 'add');
  const [selectedOrderCode, setSelectedOrderCode] = useState<string>(
    initialOrderCode ?? orders[0]?.orderCode ?? ''
  );

  const [orderCode, setOrderCode] = useState('');
  const [skuId, setSkuId] = useState(skus[0]?.id ?? '');
  const [skuName, setSkuName] = useState(skus[0]?.name ?? '');
  const [quantityUnits, setQuantityUnits] = useState<number>(100000);
  const [quantityLabel, setQuantityLabel] = useState('');
  const [riskTag, setRiskTag] = useState<ProcurementOrder['riskTag']>('WATCH');
  const [origin, setOrigin] = useState('Foreign Supplier');
  const [destination, setDestination] = useState('DKT Central Warehouse & Regional Hubs');
  const [stageIndex, setStageIndex] = useState<ShipmentStageIndex>(1);
  const [currentStatus, setCurrentStatus] = useState(DEFAULT_STAGE_STATUS[1]);
  const [edd, setEdd] = useState('');
  const [estimatedValueUsd, setEstimatedValueUsd] = useState<number>(250000);
  const [actionGuidance, setActionGuidance] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const hydrateFromOrder = (order: ProcurementOrder) => {
    setOrderCode(order.orderCode);
    setSkuId(order.skuId);
    setSkuName(order.skuName);
    setQuantityUnits(order.quantityUnits);
    setQuantityLabel(order.quantityLabel);
    setRiskTag(order.riskTag);
    setOrigin(order.origin);
    setDestination(order.destination);
    setStageIndex(order.stageIndex);
    setCurrentStatus(order.currentStatus);
    setEdd(order.edd);
    setEstimatedValueUsd(order.estimatedValueUsd ?? 0);
    setActionGuidance(order.actionGuidance);
  };

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    if (initialOrderCode) {
      const target =
        orders.find((o) => o.orderCode === initialOrderCode) ?? orders[0];
      if (target) {
        setMode('edit');
        setSelectedOrderCode(target.orderCode);
        hydrateFromOrder(target);
        return;
      }
    }
    const defaultSku = skus[0];
    setMode('add');
    setOrderCode(getNextOrderCode(orders));
    setSkuId(defaultSku?.id ?? '');
    setSkuName(defaultSku?.name ?? '');
    setQuantityUnits(100000);
    setQuantityLabel(`100,000 ${defaultSku?.unitLabel ?? 'Units'}`);
    setRiskTag('WATCH');
    setOrigin('Foreign Supplier');
    setDestination('DKT Central Warehouse & Regional Hubs');
    setStageIndex(1);
    setCurrentStatus(DEFAULT_STAGE_STATUS[1]);
    setEdd('Q1 2027');
    setEstimatedValueUsd(250000);
    setActionGuidance('');
  }, [open, initialOrderCode, orders, skus]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const linkedSku = useMemo(
    () => skus.find((s) => s.id === skuId) ?? null,
    [skus, skuId]
  );

  const computedMosDelta = useMemo(() => {
    if (!linkedSku || linkedSku.amcUnits <= 0) return 0;
    return round2(quantityUnits / linkedSku.amcUnits);
  }, [linkedSku, quantityUnits]);

  if (!open) return null;

  const handleModeSwitch = (nextMode: 'edit' | 'add') => {
    setMode(nextMode);
    setFormError(null);
    if (nextMode === 'edit') {
      const target = orders.find((o) => o.orderCode === selectedOrderCode) ?? orders[0];
      if (target) {
        setSelectedOrderCode(target.orderCode);
        hydrateFromOrder(target);
      }
    } else {
      const defaultSku = skus[0];
      setOrderCode(getNextOrderCode(orders));
      setSkuId(defaultSku?.id ?? '');
      setSkuName(defaultSku?.name ?? '');
      setQuantityUnits(100000);
      setQuantityLabel(`100,000 ${defaultSku?.unitLabel ?? 'Units'}`);
      setRiskTag('WATCH');
      setOrigin('Foreign Supplier');
      setDestination('DKT Central Warehouse & Regional Hubs');
      setStageIndex(1);
      setCurrentStatus(DEFAULT_STAGE_STATUS[1]);
      setEdd('Q1 2027');
      setEstimatedValueUsd(250000);
      setActionGuidance('');
    }
  };

  const handleSelectExisting = (code: string) => {
    setSelectedOrderCode(code);
    const target = orders.find((o) => o.orderCode === code);
    if (target) hydrateFromOrder(target);
  };

  const handleSkuChange = (nextSkuId: string) => {
    setSkuId(nextSkuId);
    const match = skus.find((s) => s.id === nextSkuId);
    if (match) {
      setSkuName(match.name);
      if (mode === 'add') {
        setQuantityLabel(`${quantityUnits.toLocaleString()} ${match.unitLabel}`);
      }
    }
  };

  const handleStageSelect = (nextStage: ShipmentStageIndex) => {
    setStageIndex(nextStage);
    setCurrentStatus(DEFAULT_STAGE_STATUS[nextStage]);
    if (nextStage === 5) setRiskTag('LOW RISK');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = orderCode.trim().toUpperCase();
    if (!cleanCode) {
      setFormError('Please enter an Order Code (e.g. ORD-09).');
      return;
    }
    if (!skuName.trim()) {
      setFormError('Please enter the shipment SKU / description.');
      return;
    }

    const nextMosImpact = linkedSku
      ? `+${computedMosDelta.toFixed(2)} MOS (${linkedSku.nationalMos.toFixed(2)} → ${(
          linkedSku.nationalMos + computedMosDelta
        ).toFixed(2)} mo)`
      : `+${computedMosDelta.toFixed(2)} MOS`;

    const orderPayload: ProcurementOrder = {
      orderCode: cleanCode,
      skuId,
      skuName: skuName.trim(),
      abcClass: 'A',
      quantityUnits: Math.max(0, Math.round(quantityUnits)),
      quantityLabel:
        quantityLabel.trim() ||
        `${Math.max(0, Math.round(quantityUnits)).toLocaleString()} ${linkedSku?.unitLabel ?? 'Units'}`,
      riskTag,
      origin: origin.trim() || 'Foreign Supplier',
      currentStatus: currentStatus.trim() || DEFAULT_STAGE_STATUS[stageIndex],
      destination: destination.trim() || 'DKT Central Warehouse & Regions',
      stageIndex,
      edd: edd.trim() || 'TBD',
      mosImpactLabel: nextMosImpact,
      mosDelta: computedMosDelta,
      actionGuidance:
        actionGuidance.trim() || 'Track supplier dispatch and port customs clearance.',
      estimatedValueUsd: Math.max(0, Math.round(estimatedValueUsd)),
    };

    onSave(orderPayload, mode === 'add');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shipment-editor-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-white border border-slate-200 rounded-lg w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Procurement &amp; Port Logistics Pipeline
            </p>
            <h2 id="shipment-editor-modal-title" className="font-display text-lg font-bold text-slate-900 mt-0.5">
              {mode === 'add' ? 'Add New Pipeline Shipment' : `Update Shipment: ${orderCode}`}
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
                Add New Shipment
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close shipment editor"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-4 flex-1 text-xs">
          {mode === 'edit' && (
            <div>
              <label htmlFor="select-existing-order" className="block font-semibold text-slate-700 mb-1">
                Select Pipeline Order to Update
              </label>
              <select
                id="select-existing-order"
                value={selectedOrderCode}
                onChange={(e) => handleSelectExisting(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900 font-medium"
              >
                {orders.map((o) => (
                  <option key={o.orderCode} value={o.orderCode}>
                    {o.orderCode} · {o.skuName} ({SHIPMENT_STAGES[o.stageIndex]})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* 6-Stage Selector */}
          <div>
            <span className="block font-semibold text-slate-700 mb-1.5">
              Pipeline Shipment Stage
            </span>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
              {SHIPMENT_STAGES.map((label, idx) => {
                const sIdx = idx as ShipmentStageIndex;
                const isActive = stageIndex === sIdx;
                const isDone = stageIndex > sIdx;
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => handleStageSelect(sIdx)}
                    className={`px-2 py-2 text-[11px] font-medium rounded-sm border text-center cursor-pointer transition-colors ${
                      isActive
                        ? sIdx === 5
                          ? 'bg-[#16A34A] border-[#16A34A] text-white font-semibold'
                          : 'bg-[#C81E24] border-[#C81E24] text-white font-semibold'
                        : isDone
                        ? 'bg-[#0E4D6B]/10 border-[#0E4D6B]/30 text-[#0E4D6B]'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-400'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            {stageIndex === 5 && (
              <p className="text-[11px] text-[#15803D] font-medium mt-1.5">
                Stage 5 (Received): Saving shifts this shipment volume into DKT Central Warehouse &amp; National SOH.
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="order-code-input" className="block font-semibold text-slate-700 mb-1">
                Order Code
              </label>
              <input
                id="order-code-input"
                type="text"
                required
                disabled={mode === 'edit'}
                value={orderCode}
                onChange={(e) => setOrderCode(e.target.value)}
                placeholder="ORD-09"
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono text-slate-900 disabled:bg-slate-100"
              />
            </div>

            <div>
              <label htmlFor="order-sku-select" className="block font-semibold text-slate-700 mb-1">
                Linked Stock SKU
              </label>
              <select
                id="order-sku-select"
                value={skuId}
                onChange={(e) => handleSkuChange(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                {skus.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.unitLabel})
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="order-sku-name" className="block font-semibold text-slate-700 mb-1">
                Consignment Display Name
              </label>
              <input
                id="order-sku-name"
                type="text"
                required
                value={skuName}
                onChange={(e) => setSkuName(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="order-qty-units" className="block font-semibold text-slate-700 mb-1">
                Quantity Units (Numeric)
              </label>
              <input
                id="order-qty-units"
                type="number"
                min={0}
                value={quantityUnits}
                onChange={(e) => setQuantityUnits(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="order-qty-label" className="block font-semibold text-slate-700 mb-1">
                Quantity Display Label
              </label>
              <input
                id="order-qty-label"
                type="text"
                value={quantityLabel}
                onChange={(e) => setQuantityLabel(e.target.value)}
                placeholder="e.g. 1,500,000 Cycles"
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="order-current-status" className="block font-semibold text-slate-700 mb-1">
                Current Status Detail
              </label>
              <input
                id="order-current-status"
                type="text"
                value={currentStatus}
                onChange={(e) => setCurrentStatus(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="order-edd-input" className="block font-semibold text-slate-700 mb-1">
                Expected Delivery Date (EDD)
              </label>
              <input
                id="order-edd-input"
                type="text"
                value={edd}
                onChange={(e) => setEdd(e.target.value)}
                placeholder="e.g. 28-Feb-2027"
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="order-origin-input" className="block font-semibold text-slate-700 mb-1">
                Origin / Supplier
              </label>
              <input
                id="order-origin-input"
                type="text"
                value={origin}
                onChange={(e) => setOrigin(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="order-dest-input" className="block font-semibold text-slate-700 mb-1">
                Destination Warehouse
              </label>
              <input
                id="order-dest-input"
                type="text"
                value={destination}
                onChange={(e) => setDestination(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>

            <div>
              <label htmlFor="order-risk-select" className="block font-semibold text-slate-700 mb-1">
                Risk Classification
              </label>
              <select
                id="order-risk-select"
                value={riskTag}
                onChange={(e) =>
                  setRiskTag(e.target.value as ProcurementOrder['riskTag'])
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md bg-white text-slate-900"
              >
                <option value="HIGH RISK">HIGH RISK</option>
                <option value="WATCH">WATCH</option>
                <option value="LOW RISK">LOW RISK</option>
              </select>
            </div>

            <div>
              <label htmlFor="order-usd-input" className="block font-semibold text-slate-700 mb-1">
                Estimated Value (USD)
              </label>
              <input
                id="order-usd-input"
                type="number"
                min={0}
                value={estimatedValueUsd}
                onChange={(e) =>
                  setEstimatedValueUsd(Math.max(0, Number(e.target.value) || 0))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono tabular-nums text-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="order-guidance-input" className="block font-semibold text-slate-700 mb-1">
                Procurement &amp; Port Clearance Action Guidance
              </label>
              <input
                id="order-guidance-input"
                type="text"
                value={actionGuidance}
                onChange={(e) => setActionGuidance(e.target.value)}
                placeholder="Expedite customs release, post GRN, or allocate to regional hubs..."
                className="w-full px-3 py-2 border border-slate-300 rounded-md text-slate-900"
              />
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-slate-600">
              Calculated MOS Lift on <strong>{linkedSku?.shortName ?? skuName}</strong>:
            </span>
            <span className="font-mono font-bold text-[#0E4D6B] tabular-nums">
              +{computedMosDelta.toFixed(2)} MOS
            </span>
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
            className="px-4 py-2 text-xs font-semibold text-white bg-[#C81E24] hover:bg-[#9E1419] rounded-md cursor-pointer whitespace-nowrap"
          >
            {mode === 'add' ? 'Add Pipeline Shipment' : 'Save Shipment Update'}
          </button>
        </div>
      </form>
    </div>
  );
}
