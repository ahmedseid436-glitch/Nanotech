import { useMemo, useState } from 'react';
import { ArrowRight, Calculator, Download, ShieldAlert } from 'lucide-react';
import type { InventorySheetId } from '../types/dashboard';
import {
  MONTHLY_POLICY_DEFAULT_MIN_MOS,
  MONTHLY_POLICY_MAX_MOS,
  evaluateMonthlyPolicyRisk,
} from '../utils/monthlyRisk';

interface InventoryUserGuideSheetProps {
  onSwitchSheet: (sheet: InventorySheetId) => void;
}

export function InventoryUserGuideSheet({ onSwitchSheet }: InventoryUserGuideSheetProps) {
  const [simSoh, setSimSoh] = useState<number>(2100000);
  const [simAmc, setSimAmc] = useState<number>(433333);
  const [simMinMos, setSimMinMos] = useState<number>(MONTHLY_POLICY_DEFAULT_MIN_MOS);

  const simEval = useMemo(
    () =>
      evaluateMonthlyPolicyRisk({
        nationalSohUnits: simSoh,
        amcUnits: simAmc,
        minMosMonths: simMinMos,
        maxMosMonths: MONTHLY_POLICY_MAX_MOS,
      }),
    [simSoh, simAmc, simMinMos]
  );

  return (
    <div className="space-y-6">
      {/* Policy Card Header */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#0E4D6B]">
              User Guide · Read Me Sheet
            </p>
            <h1 className="font-display text-xl font-bold text-slate-900 mt-0.5">
              The Min–Max &amp; Risk Logic (Based on Policy Card)
            </h1>
            <p className="text-xs text-slate-600 mt-1">
              “To calculate the risk, we compare the Current Stock against the Min–Max thresholds
              derived from the policy.”
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <a
              href="/assets/aistudio/DKT_Monthly_Stock_Status_analysis_with_risk_mitigation_plan_November_5831daf3.csv"
              download="DKT_Monthly_Stock_Status_Risk_Policy_ReadMe.csv"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#0E4D6B]" />
              Download Policy Sheet CSV
            </a>
            <button
              type="button"
              onClick={() => onSwitchSheet('monthly_risk')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md whitespace-nowrap cursor-pointer"
            >
              Open Monthly Stock &amp; Risk
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Policy Standards (National Level) */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-4 rounded-md border border-slate-200 bg-slate-50">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Policy Standard · National Level
            </p>
            <p className="font-display text-lg font-bold text-slate-900 mt-1">
              Maximum Stock (Max): {MONTHLY_POLICY_MAX_MOS} Months of Stock (MOS)
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Upper national capacity limit across DKT Central Warehouse and all 8 regional branches.
              Stock exceeding 12 MOS triggers wastage/excess mitigation.
            </p>
          </div>

          <div className="p-4 rounded-md border border-slate-200 bg-slate-50">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Policy Standard · National Level
            </p>
            <p className="font-display text-lg font-bold text-slate-900 mt-1">
              Safety Stock (Min): {MONTHLY_POLICY_DEFAULT_MIN_MOS} Months (Depend on Item Mov
              History)
            </p>
            <p className="text-xs text-slate-600 mt-1">
              Baseline reorder threshold is 6 months of stock, adjustable per SKU in the Monthly
              Stock &amp; Risk sheet based on item movement history.
            </p>
          </div>
        </div>
      </section>

      {/* Metrics Definitions */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <h2 className="font-display text-base font-bold text-slate-900">
          Metrics Definitions &amp; Calculation Formulas
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <div className="p-4 border border-slate-200 rounded-md space-y-1">
            <p className="font-bold text-slate-900">
              AMC (Average Monthly Consumption)
            </p>
            <p className="text-slate-600">
              <strong>Required Input.</strong> Average monthly national consumption across DKT
              Central Warehouse and regional distribution hubs.
            </p>
          </div>
          <div className="p-4 border border-slate-200 rounded-md space-y-1">
            <p className="font-bold text-slate-900">Min Quantity (Reorder Point)</p>
            <p className="font-mono text-[11px] text-[#0E4D6B] bg-[#0E4D6B]/5 px-2 py-1 rounded-xs inline-block">
              Min Quantity = AMC × Min MOS (6m default · depends on Item Mov History)
            </p>
            <p className="text-slate-600">
              Minimum safety stock threshold before immediate resupply is required.
            </p>
          </div>
          <div className="p-4 border border-slate-200 rounded-md space-y-1">
            <p className="font-bold text-slate-900">Max Quantity (Capacity Limit)</p>
            <p className="font-mono text-[11px] text-[#0E4D6B] bg-[#0E4D6B]/5 px-2 py-1 rounded-xs inline-block">
              Max Quantity = AMC × 12 Months
            </p>
            <p className="text-slate-600">
              Upper ceiling for national inventory holdings to avoid overstock and expiry risk.
            </p>
          </div>
          <div className="p-4 border border-slate-200 rounded-md space-y-1">
            <p className="font-bold text-slate-900">Current MOS (National Stock)</p>
            <p className="font-mono text-[11px] text-[#0E4D6B] bg-[#0E4D6B]/5 px-2 py-1 rounded-xs inline-block">
              Current MOS = National Stock (SOH) ÷ AMC
            </p>
            <p className="text-slate-600">
              Months of stock currently on hand nationwide, excluding inbound pipeline orders.
            </p>
          </div>
        </div>
      </section>

      {/* Risk Classification Rules */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-[#0E4D6B]" />
          <h2 className="font-display text-base font-bold text-slate-900">
            Risk Classification &amp; Required Mitigation Actions
          </h2>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-md border border-red-200 bg-red-50/70 space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#DC2626]" aria-hidden="true" />
              <span className="font-bold text-[#991B1B] text-sm">HIGH RISK (Stockout)</span>
            </div>
            <p className="font-mono text-[11px] text-[#991B1B]">
              Current Stock &lt; Min Quantity (Current MOS &lt; Min months)
            </p>
            <p className="text-slate-800">
              <strong>Action:</strong> Immediate Resupply required. Expedite open pipeline
              orders or issue emergency POs and prioritize zero-SOH regional hubs.
            </p>
          </div>

          <div className="p-4 rounded-md border border-amber-200 bg-amber-50/70 space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#EA580C]" aria-hidden="true" />
              <span className="font-bold text-[#9A3412] text-sm">
                MEDIUM RISK (Wastage / Excess)
              </span>
            </div>
            <p className="font-mono text-[11px] text-[#9A3412]">
              Current Stock &gt; Max Quantity (Current MOS &gt; 12 months Max)
            </p>
            <p className="text-slate-800">
              <strong>Action:</strong> Stop ordering, redistribute, or monitor expiry. Freeze new
              commitments and run FEFO branch redistribution.
            </p>
          </div>

          <div className="p-4 rounded-md border border-emerald-200 bg-emerald-50/70 space-y-2">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full bg-[#16A34A]" aria-hidden="true" />
              <span className="font-bold text-[#166534] text-sm">LOW RISK (Optimal)</span>
            </div>
            <p className="font-mono text-[11px] text-[#166534]">
              Min Quantity ≤ Current Stock ≤ Max Quantity (Min months ≤ Current MOS ≤ 12 months)
            </p>
            <p className="text-slate-800">
              <strong>Action:</strong> No action required. Continue routine weekly stock &amp;
              consumption monitoring.
            </p>
          </div>
        </div>
      </section>

      {/* Interactive Policy Calculator Sandbox */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Calculator className="w-4 h-4 text-[#0E4D6B]" />
          <h2 className="font-display text-base font-bold text-slate-900">
            Interactive Policy Threshold Check (Quick Read-Only Sandbox)
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label htmlFor="sim-soh" className="block font-semibold text-slate-700 mb-1">
              National Current Stock (SOH)
            </label>
            <input
              id="sim-soh"
              type="number"
              min={0}
              value={simSoh}
              onChange={(e) => setSimSoh(Math.max(0, Number(e.target.value) || 0))}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label htmlFor="sim-amc" className="block font-semibold text-slate-700 mb-1">
              Monthly AMC (Required Input)
            </label>
            <input
              id="sim-amc"
              type="number"
              min={1}
              value={simAmc}
              onChange={(e) => setSimAmc(Math.max(1, Number(e.target.value) || 1))}
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
            />
          </div>
          <div>
            <label htmlFor="sim-min-mos" className="block font-semibold text-slate-700 mb-1">
              Safety Stock Min (MOS · Item Mov History)
            </label>
            <input
              id="sim-min-mos"
              type="number"
              min={1}
              max={11}
              value={simMinMos}
              onChange={(e) =>
                setSimMinMos(Math.max(1, Math.min(11, Number(e.target.value) || 6)))
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-md font-mono"
            />
          </div>
        </div>

        <div className="p-4 rounded-md bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <p className="text-slate-500">Min Qty ({simEval.minMosMonths}m)</p>
            <p className="font-mono font-bold text-slate-900 text-base">
              {simEval.minQtyUnits.toLocaleString('en-US')}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Max Qty ({simEval.maxMosMonths}m)</p>
            <p className="font-mono font-bold text-slate-900 text-base">
              {simEval.maxQtyUnits.toLocaleString('en-US')}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Current MOS</p>
            <p className="font-mono font-bold text-[#0E4D6B] text-base">
              {simEval.currentMos.toFixed(2)}m
            </p>
          </div>
          <div>
            <p className="text-slate-500">Resulting Policy Status</p>
            <p
              className={`font-bold text-sm ${
                simEval.riskClassification === 'HIGH RISK'
                  ? 'text-[#DC2626]'
                  : simEval.riskClassification === 'MEDIUM RISK'
                  ? 'text-[#EA580C]'
                  : 'text-[#16A34A]'
              }`}
            >
              {simEval.riskClassification} · {simEval.policyAction}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
