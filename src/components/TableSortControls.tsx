import { ArrowDown, ArrowUp, ArrowUpDown, Layers, X } from 'lucide-react';
import type { SortCriterion } from '../types/dashboard';

interface SortableHeaderCellProps<K extends string> {
  label: string;
  sortKey: K;
  criteria: SortCriterion<K>[];
  onSort: (key: K, additive: boolean) => void;
  multiSortEnabled: boolean;
  align?: 'left' | 'right';
  className?: string;
}

export function SortableHeaderCell<K extends string>({
  label,
  sortKey,
  criteria,
  onSort,
  multiSortEnabled,
  align = 'left',
  className = '',
}: SortableHeaderCellProps<K>) {
  const idx = criteria.findIndex((c) => c.key === sortKey);
  const active = idx >= 0 ? criteria[idx] : null;

  return (
    <th
      className={`font-semibold px-3 py-3 select-none ${
        align === 'right' ? 'text-right' : 'text-left'
      } ${className}`}
    >
      <button
        type="button"
        onClick={(e) => onSort(sortKey, multiSortEnabled || e.shiftKey)}
        title="Click to sort · Shift+Click (or enable Multi-Sort) to add secondary sort column"
        className={`inline-flex items-center gap-1 font-semibold hover:text-slate-900 cursor-pointer whitespace-nowrap ${
          active ? 'text-[#0E4D6B]' : 'text-slate-600'
        }`}
      >
        <span>{label}</span>
        {active ? (
          <span className="inline-flex items-center gap-0.5 font-mono text-[10px]">
            {active.direction === 'asc' ? (
              <ArrowUp className="w-3 h-3" />
            ) : (
              <ArrowDown className="w-3 h-3" />
            )}
            {criteria.length > 1 && <span>{idx + 1}</span>}
          </span>
        ) : (
          <ArrowUpDown className="w-3 h-3 text-slate-400" />
        )}
      </button>
    </th>
  );
}

interface ActiveSortBarProps<K extends string> {
  criteria: SortCriterion<K>[];
  labels: Record<K, string>;
  multiSortEnabled: boolean;
  onToggleMultiSort: () => void;
  onFlipDirection: (key: K) => void;
  onRemoveCriterion: (key: K) => void;
  onResetSort: () => void;
}

export function ActiveSortBar<K extends string>({
  criteria,
  labels,
  multiSortEnabled,
  onToggleMultiSort,
  onFlipDirection,
  onRemoveCriterion,
  onResetSort,
}: ActiveSortBarProps<K>) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
      <div className="flex flex-wrap items-center gap-2 min-w-0">
        <span className="font-semibold text-slate-600 whitespace-nowrap">
          Sort Sequence:
        </span>
        {criteria.length === 0 ? (
          <span className="text-slate-400">Default order</span>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {criteria.map((c, idx) => (
              <span
                key={c.key}
                className="inline-flex items-center gap-1 bg-white border border-slate-300 rounded-xs px-2 py-0.5 text-slate-800"
              >
                <span className="font-mono text-[10px] text-slate-500">#{idx + 1}</span>
                <button
                  type="button"
                  onClick={() => onFlipDirection(c.key)}
                  className="font-semibold text-[#0E4D6B] hover:underline inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                  title="Click to toggle ascending/descending"
                >
                  <span>{labels[c.key] ?? c.key}</span>
                  <span>{c.direction === 'asc' ? '↑' : '↓'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveCriterion(c.key)}
                  aria-label={`Remove ${labels[c.key] ?? c.key} sort`}
                  className="text-slate-400 hover:text-[#C81E24] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onToggleMultiSort}
          aria-pressed={multiSortEnabled}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xs border font-semibold cursor-pointer whitespace-nowrap ${
            multiSortEnabled
              ? 'bg-[#0E4D6B] text-white border-[#0E4D6B]'
              : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
          }`}
        >
          <Layers className="w-3 h-3" />
          <span>{multiSortEnabled ? 'Multi-Sort On' : 'Multi-Sort (or Shift+Click)'}</span>
        </button>
        {criteria.length > 0 && (
          <button
            type="button"
            onClick={onResetSort}
            className="text-slate-600 hover:text-slate-900 font-medium hover:underline cursor-pointer whitespace-nowrap"
          >
            Reset Sort
          </button>
        )}
      </div>
    </div>
  );
}
