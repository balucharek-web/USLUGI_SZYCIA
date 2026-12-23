import {
  AlertCircle,
  Check,
  FileDown,
  Loader2,
  LogIn,
  Minus,
  Plus,
  Printer,
  Save,
  Share2,
  ShoppingCart,
  Sparkles,
  X,
} from 'lucide-react';
import type { QuoteLineItem } from '../types/domain';
import { formatLineItemQuantity, formatPln } from '../lib/quoteEngine';

interface CalculatorQuotePanelProps {
  activeOrderNumber?: string;
  hasCalculated: boolean;
  hasManualEdits: boolean;
  isQuoteStale: boolean;
  quoteItems: QuoteLineItem[];
  editedCells: Record<string, boolean>;
  missingFabricSelected: boolean;
  totalAmount: number;
  currentOrderQty: number;
  orderQtyValue: number | '';
  canSaveProjects: boolean;
  hasAddToCart: boolean;
  addingToCart: boolean;
  exportingPdf: boolean;
  shareDone: 'shared' | 'copied' | null;
  cartAddedBanner: string | null;
  onDismissCartBanner: () => void;
  onOpenCart?: () => void;
  onRequestLogin?: () => void;
  onRestoreCalculated: () => void;
  onAddToCart: () => void;
  onOpenSaveModal: () => void;
  onExportPdf: () => void;
  onShare: () => void;
  onPrintA4: () => void;
  onRecalculate: () => void;
  onRowCellChange: (itemId: string, field: 'cena' | 'ilosc', rawVal: string) => void;
  onAdjustOrderQuantity: (delta: number) => void;
  onOrderQuantityInput: (rawVal: string) => void;
  onOrderQuantityBlur: () => void;
}

export function CalculatorQuotePanel({
  activeOrderNumber,
  hasCalculated,
  hasManualEdits,
  isQuoteStale,
  quoteItems,
  editedCells,
  missingFabricSelected,
  totalAmount,
  currentOrderQty,
  orderQtyValue,
  canSaveProjects,
  hasAddToCart,
  addingToCart,
  exportingPdf,
  shareDone,
  cartAddedBanner,
  onDismissCartBanner,
  onOpenCart,
  onRequestLogin,
  onRestoreCalculated,
  onAddToCart,
  onOpenSaveModal,
  onExportPdf,
  onShare,
  onPrintA4,
  onRecalculate,
  onRowCellChange,
  onAdjustOrderQuantity,
  onOrderQuantityInput,
  onOrderQuantityBlur,
}: CalculatorQuotePanelProps) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col overflow-hidden min-h-0 flex-1">
      <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <h2 className="text-sm sm:text-base font-semibold text-slate-900 truncate">
            Kosztorys {activeOrderNumber ? `· Zlecenie #${activeOrderNumber}` : ''}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
            <span>Kliknij podkreśloną cenę lub ilość, aby skorygować</span>
            {hasManualEdits && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onRestoreCalculated}
                  className="font-semibold text-amber-700 hover:text-amber-900 underline underline-offset-2 whitespace-nowrap"
                >
                  Przywróć wyliczone
                </button>
              </>
            )}
          </div>
        </div>
        {hasCalculated && quoteItems.length > 0 && (
          <div className="no-print flex flex-wrap items-center gap-1.5 shrink-0">
            {hasAddToCart && (
              <button
                type="button"
                disabled={addingToCart}
                onClick={onAddToCart}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-60 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
                title="Dodaj ten projekt do koszyka klienta, aby przygotować kolejny projekt w ramach jednego zlecenia"
              >
                {addingToCart ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ShoppingCart className="w-3.5 h-3.5" />
                )}
                <span>Do koszyka</span>
              </button>
            )}
            {canSaveProjects ? (
              <button
                type="button"
                onClick={onOpenSaveModal}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                title="Zapisz zlecenie w bazie sklepu"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Zapisz</span>
              </button>
            ) : onRequestLogin ? (
              <button
                type="button"
                onClick={onRequestLogin}
                className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap"
                title="Zaloguj się na konto sklepu, aby zapisać zlecenie w bazie"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Zaloguj, aby zapisać</span>
              </button>
            ) : null}
            <button
              type="button"
              disabled={exportingPdf}
              onClick={onExportPdf}
              className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-60 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              {exportingPdf ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
              ) : (
                <FileDown className="w-3.5 h-3.5" />
              )}
              <span>{exportingPdf ? 'Generuję...' : 'PDF'}</span>
            </button>
            <button
              type="button"
              onClick={onShare}
              className="min-h-[36px] inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
              title="Udostępnij lub skopiuj podsumowanie wyceny dla klienta"
            >
              {shareDone ? (
                <Check className="w-3.5 h-3.5 text-emerald-700" />
              ) : (
                <Share2 className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {shareDone === 'copied' ? 'Skopiowano' : 'Udostępnij'}
              </span>
            </button>
            <button
              type="button"
              onClick={onPrintA4}
              className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>A4</span>
            </button>
          </div>
        )}
      </div>

      {cartAddedBanner && (
        <div
          role="status"
          aria-live="polite"
          className="no-print px-3.5 py-2 bg-emerald-50 border-b border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-950 shrink-0"
        >
          <div className="flex items-center gap-2 min-w-0">
            <ShoppingCart className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
            <span className="font-medium truncate">{cartAddedBanner}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenCart && (
              <button
                type="button"
                onClick={onOpenCart}
                className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap"
              >
                Otwórz koszyk
              </button>
            )}
            <button
              type="button"
              onClick={onDismissCartBanner}
              className="p-1 text-emerald-700/70 hover:text-emerald-900 shrink-0"
              aria-label="Zamknij"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {isQuoteStale && (
        <div
          role="status"
          aria-live="polite"
          className="no-print px-3.5 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-900 shrink-0"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
            <span className="truncate">
              Zmieniono dane w formularzu — przelicz wycenę, aby zaktualizować wynik.
            </span>
          </div>
          <button
            type="button"
            onClick={onRecalculate}
            className="min-h-[32px] px-2.5 py-1 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md whitespace-nowrap shrink-0 transition-colors"
          >
            Przelicz
          </button>
        </div>
      )}

      {!hasCalculated ? (
        <div className="flex-1 min-h-[200px] flex flex-col items-center justify-center p-6 text-center space-y-2.5">
          <Sparkles className="w-8 h-8 text-emerald-600/70" />
          <div className="text-sm font-semibold text-slate-800">Rozpocznij nowy projekt</div>
          <p className="text-xs sm:text-sm text-slate-500 max-w-xs">
            Wypełnij parametry projektu w formularzu i kliknij „Oblicz wycenę”, aby wyświetlić kosztorys oraz wizualizację.
          </p>
        </div>
      ) : (
        <>
          <div className="flex-1 overflow-auto min-h-0">
            {/* Mobile stacked item list (< 640px): zero horizontal scroll */}
            <div className="sm:hidden divide-y divide-slate-100">
              {quoteItems.map((item) => {
                const priceEdited = editedCells[`${item.id}_cena`];
                const qtyEdited = editedCells[`${item.id}_ilosc`];
                const isMissingFabric = item.rowType === 'tkanina' && missingFabricSelected;
                return (
                  <div key={item.id} className="px-4 py-3 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-slate-900 leading-snug">
                          {item.opis}
                        </div>
                        <div className="text-[11px] font-mono-num text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-1.5">
                          <span>Ref. {item.referencja}</span>
                          {isMissingFabric && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-sans font-semibold text-amber-700">
                                Nie wybrano tkaniny (0,00 zł)
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                      <span className="text-sm font-mono-num font-bold text-slate-900 whitespace-nowrap shrink-0">
                        {formatPln(item.suma)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-slate-600">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min={0}
                          aria-label={`Cena: ${item.opis}`}
                          value={item.cenaJednostkowa}
                          onChange={(e) => onRowCellChange(item.id, 'cena', e.target.value)}
                          className={`w-20 min-h-[36px] text-right font-mono-num text-[13px] px-1.5 py-1 rounded transition-colors ${
                            priceEdited
                              ? 'bg-amber-100 border border-amber-400 text-slate-900 font-semibold'
                              : 'bg-slate-50/80 border-b border-dashed border-slate-400 text-slate-900 focus:bg-white focus:border-emerald-600 focus:border-solid'
                          }`}
                        />
                        <span className="text-slate-400">zł ×</span>
                        {item.editableQty ? (
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="number"
                              inputMode="decimal"
                              step={item.jednostka === 'mb' ? '0.01' : '1'}
                              min={0}
                              aria-label={`Ilość: ${item.opis}`}
                              value={item.ilosc}
                              onChange={(e) => onRowCellChange(item.id, 'ilosc', e.target.value)}
                              className={`w-16 min-h-[36px] text-right font-mono-num text-[13px] px-1.5 py-1 rounded transition-colors ${
                                qtyEdited
                                  ? 'bg-amber-100 border border-amber-400 text-slate-900 font-semibold'
                                  : 'bg-slate-50/80 border-b border-dashed border-slate-400 text-slate-900 focus:bg-white focus:border-emerald-600 focus:border-solid'
                              }`}
                            />
                            <span className="text-slate-500">{item.jednostka}</span>
                          </div>
                        ) : (
                          <span className="font-mono-num text-slate-700 font-medium">
                            {formatLineItemQuantity(item)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop / tablet structured 5-column table (>= 640px) */}
            <table className="hidden sm:table w-full text-left border-collapse text-[13px]">
              <thead className="sticky top-0 z-10">
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 px-3">Ref.</th>
                  <th className="py-2.5 px-2.5">Opis pozycji</th>
                  <th className="py-2.5 px-2 text-right">Cena</th>
                  <th className="py-2.5 px-2 text-right">Ilość</th>
                  <th className="py-2.5 px-3 text-right">Wartość</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {quoteItems.map((item) => {
                  const priceEdited = editedCells[`${item.id}_cena`];
                  const qtyEdited = editedCells[`${item.id}_ilosc`];
                  const isMissingFabric = item.rowType === 'tkanina' && missingFabricSelected;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                        {item.referencja}
                      </td>
                      <td className="py-2 px-2.5 text-slate-900 font-medium leading-snug">
                        <div>{item.opis}</div>
                        {isMissingFabric && (
                          <div className="text-[11px] font-semibold text-amber-700 mt-0.5">
                            Nie wybrano tkaniny (0,00 zł)
                          </div>
                        )}
                      </td>
                      <td className="py-1.5 px-2 text-right whitespace-nowrap">
                        <input
                          type="number"
                          inputMode="decimal"
                          step="0.01"
                          min={0}
                          aria-label={`Cena: ${item.opis}`}
                          value={item.cenaJednostkowa}
                          onChange={(e) => onRowCellChange(item.id, 'cena', e.target.value)}
                          className={`w-[74px] text-right font-mono-num text-[13px] px-1.5 py-1 rounded transition-colors ${
                            priceEdited
                              ? 'bg-amber-100 border border-amber-400 text-slate-900 font-semibold'
                              : 'bg-transparent border border-transparent border-b-slate-300 border-b-dashed hover:border-slate-300 hover:border-solid focus:bg-white focus:border-emerald-600 focus:border-solid'
                          }`}
                        />
                      </td>
                      <td className="py-1.5 px-2 text-right whitespace-nowrap">
                        {item.editableQty ? (
                          <div className="inline-flex items-center gap-1 justify-end">
                            <input
                              type="number"
                              inputMode="decimal"
                              step={item.jednostka === 'mb' ? '0.01' : '1'}
                              min={0}
                              aria-label={`Ilość: ${item.opis}`}
                              value={item.ilosc}
                              onChange={(e) => onRowCellChange(item.id, 'ilosc', e.target.value)}
                              className={`w-16 text-right font-mono-num text-[13px] px-1.5 py-1 rounded transition-colors ${
                                qtyEdited
                                  ? 'bg-amber-100 border border-amber-400 text-slate-900 font-semibold'
                                  : 'bg-transparent border border-transparent border-b-slate-300 border-b-dashed hover:border-slate-300 hover:border-solid focus:bg-white focus:border-emerald-600 focus:border-solid'
                              }`}
                            />
                            <span className="text-xs text-slate-500">{item.jednostka}</span>
                          </div>
                        ) : (
                          <span className="font-mono-num text-xs text-slate-700">
                            {formatLineItemQuantity(item)}
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                        {formatPln(item.suma)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pinned Total Footer */}
          <div className="bg-slate-50 border-t-2 border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                Ilość sztuk:
              </span>
              <div className="inline-flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white focus-within:ring-2 focus-within:ring-emerald-600/20 focus-within:border-emerald-600 transition-colors">
                <button
                  type="button"
                  onClick={() => onAdjustOrderQuantity(-1)}
                  disabled={currentOrderQty <= 1}
                  className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 border-r border-slate-200 disabled:opacity-40 disabled:hover:bg-slate-50 disabled:hover:text-slate-600 disabled:cursor-not-allowed transition-colors"
                  aria-label="Zmniejsz ilość sztuk"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={50}
                  step="1"
                  value={orderQtyValue}
                  onChange={(e) => onOrderQuantityInput(e.target.value)}
                  onBlur={onOrderQuantityBlur}
                  aria-label="Ilość sztuk w podsumowaniu"
                  className="w-10 h-10 sm:h-8 text-center text-xs font-mono-num font-bold text-slate-900 bg-white focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                />
                <button
                  type="button"
                  onClick={() => onAdjustOrderQuantity(1)}
                  disabled={currentOrderQty >= 50}
                  className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 border-l border-slate-200 disabled:opacity-40 disabled:hover:bg-slate-50 disabled:hover:text-slate-600 disabled:cursor-not-allowed transition-colors"
                  aria-label="Zwiększ ilość sztuk"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-baseline gap-2.5 ml-auto">
              <span className="text-xs font-bold text-slate-600 whitespace-nowrap">
                Suma całkowita
              </span>
              <span className="text-xl font-mono-num font-bold text-emerald-700 whitespace-nowrap">
                {formatPln(totalAmount)}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
