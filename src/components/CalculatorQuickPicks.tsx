import { Clock, Ruler } from 'lucide-react';
import type { StoreProduct } from '../types/domain';
import {
  CURTAIN_DIMENSION_PRESETS,
  SHORTENING_HEIGHT_PRESETS,
} from '../lib/recentSelections';

interface RecentFabricsBarProps {
  recentProducts: StoreProduct[];
  selectedProductId?: string | null;
  onSelect: (product: StoreProduct) => void;
}

export function RecentFabricsBar({
  recentProducts,
  selectedProductId,
  onSelect,
}: RecentFabricsBarProps) {
  if (recentProducts.length === 0) return null;

  return (
    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 shrink-0">
        <Clock className="w-3 h-3 text-slate-500" />
        <span>Ostatnie:</span>
      </span>
      {recentProducts.slice(0, 4).map((p) => {
        const isSelected = p.id === selectedProductId;
        const shortLabel = (p.opis || p.referencja)
          .replace(/^(E\s+)?(TK\/MB|FIR\/MB)\s*/i, '')
          .trim()
          .slice(0, 22);
        return (
          <button
            key={p.id}
            type="button"
            onClick={() => onSelect(p)}
            title={`${p.referencja} — ${p.opis || ''}`}
            className={`px-2 py-1 text-[11px] font-medium rounded-md border transition-colors whitespace-nowrap max-w-[180px] truncate ${
              isSelected
                ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-emerald-50/70 hover:border-emerald-300 hover:text-emerald-950'
            }`}
          >
            <span className="font-mono-num">{p.referencja}</span>
            {shortLabel && shortLabel !== p.referencja ? ` · ${shortLabel}` : ''}
          </button>
        );
      })}
    </div>
  );
}

interface QuickDimensionPresetsProps {
  isShortening: boolean;
  currentWidth: number | '';
  currentHeight: number | '';
  onSelectPair: (widthCm: number, heightCm: number) => void;
  onSelectHeight: (heightCm: number) => void;
}

export function QuickDimensionPresets({
  isShortening,
  currentWidth,
  currentHeight,
  onSelectPair,
  onSelectHeight,
}: QuickDimensionPresetsProps) {
  return (
    <div className="mt-1.5 flex items-center gap-1.5 flex-wrap">
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 shrink-0">
        <Ruler className="w-3 h-3 text-slate-500" />
        <span>{isShortening ? 'Docelowa wys.:' : 'Szybkie:'}</span>
      </span>
      {isShortening
        ? SHORTENING_HEIGHT_PRESETS.map((h) => {
            const active = Number(currentHeight) === h;
            return (
              <button
                key={h}
                type="button"
                onClick={() => onSelectHeight(h)}
                className={`px-2 py-1 text-[11px] font-mono-num rounded border transition-colors ${
                  active
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {h} cm
              </button>
            );
          })
        : CURTAIN_DIMENSION_PRESETS.map((preset) => {
            const active =
              Number(currentWidth) === preset.szerokosc &&
              Number(currentHeight) === preset.wysokosc;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => onSelectPair(preset.szerokosc, preset.wysokosc)}
                className={`px-2 py-1 text-[11px] font-mono-num rounded border transition-colors ${
                  active
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
    </div>
  );
}
