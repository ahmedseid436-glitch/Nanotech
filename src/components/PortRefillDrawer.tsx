import { useEffect, useState } from 'react';
import { CheckCircle2, Pencil, Truck, X } from 'lucide-react';
import type { ProcurementOrder, ShipmentStageIndex, StockSku } from '../types/dashboard';
import {
  POLICY_MAX_MOS,
  POLICY_MIN_MOS,
  SHIPMENT_STAGES,
  calculateOrderRefillPlan,
} from '../utils/analytics';
import { StatusText } from './StatusText';

interface PortRefillDrawerProps {
  sku: StockSku | null;
  linkedOrders: ProcurementOrder[];
  onClose: () => void;
  onAdvanceOrderStage: (orderCode: string, newStage: ShipmentStageIndex) => void;
  onEditSku?: (skuId: string) => void;
  onEditOrder?: (orderCode: string) => void;
  canEditStock?: boolean;
  canEditPipeline?: boolean;
}

export function PortRefillDrawer({
  sku,
  linkedOrders,
  onClose,
  onAdvanceOrderStage,
  onEditSku,
  onEditOrder,
  canEditStock = true,
  canEditPipeline = true,
}: PortRefillDrawerProps) {
  const [targetMaxMos, setTargetMaxMos] = useState<number>(POLICY_MAX_MOS);

  useEffect(() => {
    if (!sku) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sku, onClose]);

  if (!sku) return null;

  const refill = calculateOrderRefillPlan(sku, targetMaxMos);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/45"
      role="dialog"
      aria-modal="true"
      aria-labelledby="port-refill-drawer-title"
    >
      <button
        type="button"
        aria-label="Close Port and Refill 360 panel backdrop"
        onClick={onClose}
        className="flex-1 cursor-default"
      />
      <div className="w-full max-w-2xl bg-white h-full overflow-y-auto border-l border-slate-200 flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-[#0E4D6B] text-white px-6 py-4 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-sky-100 font-mono">
              Port &amp; Refill 360° Inspector · Class {sku.abcClass} SKU
            </p>
            <h2 id="port-refill-drawer-title" className="font-display text-lg font-bold mt-0.5">
              {sku.name}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {canEditStock && onEditSku && (
              <button
                type="button"
                onClick={() => onEditSku(sku.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-white/15 hover:bg-white/25 rounded-md whitespace-nowrap cursor-pointer"
              >
                <Pencil className="w-3.5 h-3.5" />
                Edit Stock
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Port and Refill 360 drawer"
              className="p-2 rounded-md text-sky-100 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-6 flex-1">
          {/* National Coverage Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="border border-slate-200 rounded-md p-3">
              <p className="text-[11px] text-slate-500">National SOH</p>
              <p className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                {sku.nationalMos.toFixed(2)} mo
              </p>
              <p className="font-mono text-[11px] text-slate-500">
                {sku.nationalSohUnits.toLocaleString()} {sku.unitLabel}
              </p>
            </div>
            <div className="border border-slate-200 rounded-md p-3">
              <p className="text-[11px] text-slate-500">Incoming Pipeline</p>
              <p className="font-mono tabular-nums text-lg font-bold text-[#0E4D6B] mt-0.5">
                +{sku.pipelineMos.toFixed(2)} mo
              </p>
              <p className="font-mono text-[11px] text-slate-500">
                {sku.pipelineUnits.toLocaleString()} {sku.unitLabel}
              </p>
            </div>
            <div className="border border-slate-200 rounded-md p-3">
              <p className="text-[11px] text-slate-500">Post-Pipeline Total</p>
              <p className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                {sku.totalMos.toFixed(2)} mo
              </p>
              <p className="text-[11px] text-slate-500">
                <StatusText status={sku.riskLevel} className="text-[11px]" />
              </p>
            </div>
            <div className="border border-slate-200 rounded-md p-3">
              <p className="text-[11px] text-slate-500">Avg Monthly Demand</p>
              <p className="font-mono tabular-nums text-lg font-bold text-slate-900 mt-0.5">
                {sku.amcUnits.toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500">{sku.unitLabel} / month</p>
            </div>
          </div>

          {/* Action Note */}
          <div className="bg-slate-50 border border-slate-200 rounded-md p-4 text-xs space-y-1">
            <p className="font-semibold text-slate-900">Operational Priority &amp; Expiry Watch</p>
            <p className="text-slate-700 leading-relaxed">{sku.actionNote}</p>
            {sku.flaggedBatch && (
              <p className="font-mono text-[#B45309] pt-1">
                Flagged Batch: {sku.flaggedBatch} · Expiry Alerts: {sku.expiryAlertsCount}
              </p>
            )}
          </div>

          {/* Interactive Live Shipment Stage Tracker */}
          {linkedOrders.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#0E4D6B]" />
                  Linked Active Orders — Live Stage &amp; Receipt Tracker
                </h3>
                <span className="text-[11px] text-slate-500">
                  Update stage to simulate DKT Central Warehouse GRN receipt live
                </span>
              </div>

              {linkedOrders.map((order) => (
                <div
                  key={order.orderCode}
                  className="border border-slate-200 rounded-md p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-semibold text-slate-900">
                        {order.orderCode} · {order.quantityLabel}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {order.origin} → {order.destination} · EDD: {order.edd}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      {canEditPipeline && onEditOrder && (
                        <button
                          type="button"
                          onClick={() => onEditOrder(order.orderCode)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-sm cursor-pointer whitespace-nowrap"
                        >
                          <Pencil className="w-3 h-3 text-[#0E4D6B]" />
                          Edit
                        </button>
                      )}
                      <StatusText status={order.riskTag} />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                    {SHIPMENT_STAGES.map((stageName, idx) => {
                      const stageIdx = idx as ShipmentStageIndex;
                      const isActive = order.stageIndex === stageIdx;
                      const isDone = order.stageIndex > stageIdx;
                      return (
                        <button
                          key={stageName}
                          type="button"
                          disabled={!canEditPipeline}
                          onClick={() => {
                            if (canEditPipeline) {
                              onAdvanceOrderStage(order.orderCode, stageIdx);
                            }
                          }}
                          className={`px-2 py-2 text-[11px] font-medium rounded-sm border text-center transition-colors ${
                            canEditPipeline ? 'cursor-pointer' : 'cursor-default opacity-85'
                          } ${
                            isActive
                              ? stageIdx === 5
                                ? 'bg-[#16A34A] border-[#16A34A] text-white font-semibold'
                                : 'bg-[#C81E24] border-[#C81E24] text-white font-semibold'
                              : isDone
                              ? 'bg-[#0E4D6B]/10 border-[#0E4D6B]/30 text-[#0E4D6B]'
                              : 'bg-white border-slate-200 text-slate-600'
                          }`}
                        >
                          {stageName}
                        </button>
                      );
                    })}
                  </div>

                  {order.stageIndex === 5 && (
                    <p className="text-xs text-[#15803D] font-medium inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      GRN Posted: Pipeline volume shifted into DKT Central Warehouse &amp; National SOH live.
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Interactive Order Refill Calculation */}
          <div className="border border-slate-200 rounded-md p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Policy Min–Max Order Refill Calculation
                </h3>
                <p className="text-xs text-slate-500">
                  Policy Band: {POLICY_MIN_MOS}–{POLICY_MAX_MOS} months · Status:{' '}
                  <strong className="text-slate-800">{refill.postPipelineStatus}</strong>
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <label htmlFor="refill-target-mos" className="text-slate-600 font-medium">
                  Target Max MOS:
                </label>
                <input
                  id="refill-target-mos"
                  type="number"
                  min={5}
                  max={18}
                  step={1}
                  value={targetMaxMos}
                  onChange={(e) => setTargetMaxMos(Math.max(5, Math.min(18, Number(e.target.value) || 12)))}
                  className="w-16 px-2 py-1 border border-slate-300 rounded-sm font-mono tabular-nums text-right text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs pt-2 border-t border-slate-100">
              <div>
                <p className="text-slate-500">Gap to 5m Min</p>
                <p className="font-mono tabular-nums text-base font-bold text-[#B91C1C] mt-0.5">
                  {refill.gapToMinMos.toFixed(2)} mo
                </p>
              </div>
              <div>
                <p className="text-slate-500">Gap to {targetMaxMos}m Max</p>
                <p className="font-mono tabular-nums text-base font-bold text-slate-900 mt-0.5">
                  {refill.gapToMaxMos.toFixed(2)} mo
                </p>
              </div>
              <div>
                <p className="text-slate-500">Recommended Refill Qty</p>
                <p className="font-mono tabular-nums text-base font-bold text-[#0E4D6B] mt-0.5">
                  {refill.recommendedOrderUnits.toLocaleString()} {sku.unitLabel}
                </p>
              </div>
            </div>
          </div>

          {/* DKT Central Warehouse + 8 Regional Branches (incl. Dessie) Stock Balance Table */}
          <div>
            <h3 className="font-display text-sm font-bold text-slate-900 mb-2.5">
              National Warehouse &amp; 8-Region Branch Stock Balance ({sku.regions.length} Hubs)
            </h3>
            <div className="border border-slate-200 rounded-md overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="text-left font-semibold px-3 py-2.5">Hub / Regional Branch</th>
                    <th className="text-right font-semibold px-3 py-2.5">SOH ({sku.unitLabel})</th>
                    <th className="text-right font-semibold px-3 py-2.5">Monthly AMC</th>
                    <th className="text-right font-semibold px-3 py-2.5">MOS</th>
                    <th className="text-left font-semibold px-3 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sku.regions.map((reg) => (
                    <tr
                      key={reg.branch}
                      className={reg.sohUnits === 0 ? 'bg-red-50/40' : 'hover:bg-slate-50'}
                    >
                      <td className="px-3 py-2.5 font-medium text-slate-900">{reg.branch}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800">
                        {reg.sohUnits.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {reg.monthlyDemand.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {reg.mos.toFixed(2)}m
                      </td>
                      <td className="px-3 py-2.5">
                        <StatusText status={reg.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
