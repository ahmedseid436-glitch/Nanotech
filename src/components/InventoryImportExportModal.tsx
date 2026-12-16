import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ShieldAlert,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import type { MonthlyRiskOverride, ProcurementOrder, StockSku } from '../types/dashboard';
import {
  exportPipelineShipmentsCsv,
  exportPipelineTemplateCsv,
  exportWeeklyStockCsv,
  exportWeeklyStockTemplateCsv,
  parsePipelineShipmentsCsv,
  parseWeeklyStockCsv,
} from '../utils/inventoryDataIo';
import {
  buildMonthlyRiskRows,
  exportMonthlyRiskCsv,
  exportMonthlyRiskTemplateCsv,
  parseMonthlyRiskCsv,
} from '../utils/monthlyRisk';

export type ImportExportTab = 'stock' | 'pipeline' | 'monthly_risk';

interface InventoryImportExportModalProps {
  open: boolean;
  initialTab?: ImportExportTab;
  allowedTabs?: ImportExportTab[];
  skus: StockSku[];
  orders: ProcurementOrder[];
  monthlyRiskOverrides?: Record<string, MonthlyRiskOverride>;
  onClose: () => void;
  onApplyStockImport: (nextSkus: StockSku[], summaryLabel: string) => void;
  onApplyPipelineImport: (
    nextOrders: ProcurementOrder[],
    nextSkus: StockSku[],
    summaryLabel: string
  ) => void;
  onApplyMonthlyRiskImport?: (
    nextSkus: StockSku[],
    nextOverrides: Record<string, MonthlyRiskOverride>,
    summaryLabel: string
  ) => void;
}

function triggerCsvDownload(csvContent: string, fileName: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

export function InventoryImportExportModal({
  open,
  initialTab = 'stock',
  allowedTabs = ['stock', 'pipeline', 'monthly_risk'],
  skus,
  orders,
  monthlyRiskOverrides = {},
  onClose,
  onApplyStockImport,
  onApplyPipelineImport,
  onApplyMonthlyRiskImport,
}: InventoryImportExportModalProps) {
  const effectiveInitialTab = allowedTabs.includes(initialTab)
    ? initialTab
    : allowedTabs[0] ?? 'stock';
  const [activeTab, setActiveTab] = useState<ImportExportTab>(effectiveInitialTab);
  const [csvText, setCsvText] = useState('');
  const [sourceFileName, setSourceFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setActiveTab(allowedTabs.includes(initialTab) ? initialTab : allowedTabs[0] ?? 'stock');
    setCsvText('');
    setSourceFileName(null);
    setFileError(null);
  }, [open, initialTab, allowedTabs]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const stockPreview = useMemo(() => {
    if (activeTab !== 'stock' || !csvText.trim()) return null;
    return parseWeeklyStockCsv(csvText, skus);
  }, [activeTab, csvText, skus]);

  const pipelinePreview = useMemo(() => {
    if (activeTab !== 'pipeline' || !csvText.trim()) return null;
    return parsePipelineShipmentsCsv(csvText, orders, skus);
  }, [activeTab, csvText, orders, skus]);

  const monthlyRiskPreview = useMemo(() => {
    if (activeTab !== 'monthly_risk' || !csvText.trim()) return null;
    return parseMonthlyRiskCsv(csvText, skus, monthlyRiskOverrides);
  }, [activeTab, csvText, skus, monthlyRiskOverrides]);

  if (!open) return null;

  const activePreview =
    activeTab === 'stock'
      ? stockPreview
      : activeTab === 'pipeline'
      ? pipelinePreview
      : monthlyRiskPreview;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv') && !file.type.includes('csv') && !file.type.includes('text')) {
      setFileError('Please select a valid .csv file exported from Excel or Google Sheets.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      if (!content.includes(',')) {
        setFileError('The selected file does not contain comma-separated CSV columns.');
        return;
      }
      setFileError(null);
      setSourceFileName(file.name);
      setCsvText(content);
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleExportCurrent = () => {
    const dateStamp = new Date().toISOString().slice(0, 10);
    if (activeTab === 'stock') {
      triggerCsvDownload(
        exportWeeklyStockCsv(skus),
        `DKT_Ethiopia_Weekly_Stock_Status_${dateStamp}.csv`
      );
    } else if (activeTab === 'pipeline') {
      triggerCsvDownload(
        exportPipelineShipmentsCsv(orders, skus),
        `DKT_Ethiopia_Pipeline_Shipments_${dateStamp}.csv`
      );
    } else {
      const rows = buildMonthlyRiskRows(skus, monthlyRiskOverrides);
      triggerCsvDownload(
        exportMonthlyRiskCsv(rows),
        `DKT_Monthly_Stock_Status_Risk_Mitigation_${dateStamp}.csv`
      );
    }
  };

  const handleDownloadSampleTemplate = () => {
    if (activeTab === 'stock') {
      triggerCsvDownload(
        exportWeeklyStockTemplateCsv(skus),
        'DKT_Weekly_Stock_Status_Template.csv'
      );
    } else if (activeTab === 'pipeline') {
      triggerCsvDownload(
        exportPipelineTemplateCsv(orders, skus),
        'DKT_Pipeline_Shipment_Template.csv'
      );
    } else {
      triggerCsvDownload(
        exportMonthlyRiskTemplateCsv(skus, monthlyRiskOverrides),
        'DKT_Monthly_Stock_Risk_Template.csv'
      );
    }
  };

  const handleConfirmImport = () => {
    if (activeTab === 'stock' && stockPreview && stockPreview.errors.length === 0) {
      const label = sourceFileName
        ? `${sourceFileName} (${stockPreview.updatedCount} updated, ${stockPreview.addedCount} added)`
        : `Weekly Stock CSV (${stockPreview.updatedCount} updated, ${stockPreview.addedCount} added)`;
      onApplyStockImport(stockPreview.nextSkus, label);
      onClose();
    } else if (activeTab === 'pipeline' && pipelinePreview && pipelinePreview.errors.length === 0) {
      const label = sourceFileName
        ? `${sourceFileName} (${pipelinePreview.updatedCount} updated, ${pipelinePreview.addedCount} added)`
        : `Pipeline Shipment CSV (${pipelinePreview.updatedCount} updated, ${pipelinePreview.addedCount} added)`;
      onApplyPipelineImport(pipelinePreview.nextOrders, pipelinePreview.nextSkus, label);
      onClose();
    } else if (
      activeTab === 'monthly_risk' &&
      monthlyRiskPreview &&
      monthlyRiskPreview.errors.length === 0
    ) {
      const label = sourceFileName
        ? `${sourceFileName} (${monthlyRiskPreview.updatedCount} updated, ${monthlyRiskPreview.addedCount} added)`
        : `Monthly Stock & Risk CSV (${monthlyRiskPreview.updatedCount} updated, ${monthlyRiskPreview.addedCount} added)`;
      onApplyMonthlyRiskImport?.(
        monthlyRiskPreview.nextSkus,
        monthlyRiskPreview.nextOverrides,
        label
      );
      onClose();
    }
  };

  const canApply =
    Boolean(activePreview) &&
    activePreview!.errors.length === 0 &&
    activePreview!.updatedCount + activePreview!.addedCount > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inventory-io-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Procurement &amp; Logistics Data Exchange
            </p>
            <h2 id="inventory-io-modal-title" className="font-display text-lg font-bold text-slate-900 mt-0.5">
              Import &amp; Export Inventory, Pipeline, and Monthly Risk CSV
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import and export modal"
            className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Selector */}
        <div className="px-6 pt-4 border-b border-slate-200 bg-slate-50 flex items-center gap-2 overflow-x-auto">
          {allowedTabs.includes('stock') && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('stock');
                setCsvText('');
                setSourceFileName(null);
                setFileError(null);
              }}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'stock'
                  ? 'border-[#0E4D6B] text-[#0E4D6B] bg-white rounded-t-md'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileSpreadsheet className="w-4 h-4" />
              Weekly Stock Status ({skus.length} SKUs)
            </button>
          )}
          {allowedTabs.includes('pipeline') && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('pipeline');
                setCsvText('');
                setSourceFileName(null);
                setFileError(null);
              }}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'pipeline'
                  ? 'border-[#C81E24] text-[#C81E24] bg-white rounded-t-md'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <Truck className="w-4 h-4" />
              Pipeline Shipment Status ({orders.length} Orders)
            </button>
          )}
          {allowedTabs.includes('monthly_risk') && (
            <button
              type="button"
              onClick={() => {
                setActiveTab('monthly_risk');
                setCsvText('');
                setSourceFileName(null);
                setFileError(null);
              }}
              className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'monthly_risk'
                  ? 'border-[#0E4D6B] text-[#0E4D6B] bg-white rounded-t-md'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              <ShieldAlert className="w-4 h-4" />
              Monthly Stock &amp; Risk ({skus.length} SKUs)
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 flex-1">
          {/* Export & Template Section */}
          <div className="border border-slate-200 rounded-md p-4 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                {activeTab === 'stock'
                  ? 'Export Weekly Stock Status CSV'
                  : activeTab === 'pipeline'
                  ? 'Export Procurement Pipeline Shipments CSV'
                  : 'Export Monthly Stock & Risk Mitigation CSV'}
              </h3>
              <p className="text-xs text-slate-600 mt-0.5">
                {activeTab === 'stock'
                  ? 'DKT Weekly Stock sheet format: S/N, Product, Unit, Adama, Addis Ababa, Bahir Dar, Dessie, Dire Dawa, Hawassa, Jimma, CWH, and Total (0 shown as -).'
                  : activeTab === 'pipeline'
                  ? 'DKT Pipeline sheet format: S/N, Order Code, Product, Unit, Quantity, Risk Tag, Origin, Current Status, Stage, Destination, EDD, USD value, and MOS Lift.'
                  : 'Standard Inventory + Policy Risk format: S/N, SKU ID, Product, Short Name, ABC Class, Unit, Linked Order Code, National SOH, Monthly AMC, Pipeline Units, Min MOS, Min/Max Qty, Current/Total MOS, Risk Classification, and Mitigation Plan.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleDownloadSampleTemplate}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Template
              </button>
              <button
                type="button"
                onClick={handleExportCurrent}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0E4D6B] hover:bg-[#0A3A52] rounded-md whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export All ({activeTab === 'pipeline' ? orders.length : skus.length})
              </button>
            </div>
          </div>

          {/* Import Section */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  {activeTab === 'stock'
                    ? 'Import Weekly Stock Status from Procurement / Logistics CSV'
                    : activeTab === 'pipeline'
                    ? 'Import Pipeline Shipment Updates from Procurement Team CSV'
                    : 'Import Monthly Stock & Risk Plan CSV (Standard Inventory Schema)'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {activeTab === 'stock'
                    ? 'Supports the DKT Weekly Stock Status export (banner rows, S/N, Product, Unit, 8 branches incl. CWH, Total, and "-" zeros) and matches existing items automatically.'
                    : activeTab === 'pipeline'
                    ? 'Supports DKT Pipeline Shipment sheets (S/N, Order Code, Product, Unit, Quantity, Stage, Current Status, EDD) and updates existing consignments automatically.'
                    : 'Supports both Monthly Stock & Risk exports and standard Weekly Stock CSVs (updates or adds SKUs, recalculates Min–Max & Risk levels, and saves safety stock / mitigation overrides).'}
                </p>
              </div>
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileUpload}
                  className="hidden"
                  aria-label="Choose CSV file to import"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 hover:bg-slate-50 rounded-md whitespace-nowrap cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-[#C81E24]" />
                  {sourceFileName ? `File: ${sourceFileName}` : 'Upload .CSV File'}
                </button>
              </div>
            </div>

            {fileError && (
              <p role="alert" className="text-xs font-medium text-[#B91C1C]">
                {fileError}
              </p>
            )}

            <div>
              <label htmlFor="inventory-csv-paste" className="sr-only">
                Paste CSV rows
              </label>
              <textarea
                id="inventory-csv-paste"
                value={csvText}
                onChange={(e) => {
                  setCsvText(e.target.value);
                  setSourceFileName(null);
                  setFileError(null);
                }}
                rows={5}
                placeholder={
                  activeTab === 'stock'
                    ? 'Upload a .csv file above or paste CSV rows here (DKT Weekly Stock format: S/N, Product, Unit, Adama, Addis Ababa, Bahir Dar, Dessie, Dire Dawa, Hawassa, Jimma, CWH, Total)...'
                    : activeTab === 'pipeline'
                    ? 'Upload a .csv file above or paste CSV rows here (DKT Pipeline format: S/N, Order Code, Product, Unit, Quantity, Risk Tag, Origin, Current Status, Stage, Destination, EDD)...'
                    : 'Upload a .csv file above or paste CSV rows here (Standard Inventory + Risk format: SKU ID, Product, Short Name, ABC Class, Unit, National SOH, Monthly AMC, Pipeline Units, Min MOS (Safety), Risk Mitigation Plan, Mitigation Status)...'
                }
                className="w-full px-3 py-2.5 text-xs font-mono border border-slate-300 rounded-md bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#0E4D6B]"
              />
            </div>

            {/* Live Import Preview */}
            {activePreview && (
              <div className="border border-slate-200 rounded-md overflow-hidden">
                {activePreview.errors.length > 0 ? (
                  <div className="p-3 bg-red-50 text-xs text-[#991B1B] font-medium">
                    {activePreview.errors.join(' ')}
                  </div>
                ) : (
                  <>
                    <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900 inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-[#16A34A]" />
                        Ready to apply: {activePreview.updatedCount} updated · {activePreview.addedCount} new
                        {activePreview.skippedCount > 0 ? ` · ${activePreview.skippedCount} skipped` : ''}
                      </span>
                      <span className="text-slate-500">
                        Review parsed rows below before applying
                      </span>
                    </div>
                    <div className="max-h-44 overflow-y-auto divide-y divide-slate-100">
                      {activePreview.previewRows.map((row, idx) => (
                        <div
                          key={`${row.action}-${row.key}-${idx}`}
                          className="px-4 py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-slate-900 truncate block">
                              {row.label}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
                              {row.detail}
                            </span>
                          </div>
                          <span
                            className={`font-mono text-[11px] font-semibold whitespace-nowrap ${
                              row.action === 'add' ? 'text-[#0E4D6B]' : 'text-[#15803D]'
                            }`}
                          >
                            {row.action === 'add' ? 'Add New' : 'Update'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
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
            type="button"
            disabled={!canApply}
            onClick={handleConfirmImport}
            className={`px-4 py-2 text-xs font-semibold text-white rounded-md transition-colors whitespace-nowrap ${
              canApply
                ? 'bg-[#C81E24] hover:bg-[#9E1419] cursor-pointer'
                : 'bg-slate-300 cursor-not-allowed'
            }`}
          >
            Apply{' '}
            {activeTab === 'stock'
              ? 'Weekly Stock'
              : activeTab === 'pipeline'
              ? 'Pipeline'
              : 'Monthly Stock & Risk'}{' '}
            Import
          </button>
        </div>
      </div>
    </div>
  );
}

