import { useEffect } from 'react';
import { Check, Minus, Plus, X } from 'lucide-react';
import type { SelectedThreadItem, StoreProduct } from '../types/domain';
import { formatPln } from '../lib/quoteEngine';
import { MIN_SEARCH_QUERY_LENGTH } from '../lib/productSearch';

interface ThreadPickerModalProps {
  search: string;
  onSearchChange: (val: string) => void;
  threads: StoreProduct[];
  selectedNici: SelectedThreadItem[];
  loading?: boolean;
  onAddThread: (prod: StoreProduct) => void;
  onUpdateThreadQty: (ref: string, nextQty: number) => void;
  onClose: () => void;
}

export function ThreadPickerModal({
  search,
  onSearchChange,
  threads,
  selectedNici,
  loading = false,
  onAddThread,
  onUpdateThreadQty,
  onClose,
}: ThreadPickerModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const qtyByRef = new Map<string, number>();
  let totalSelectedSpools = 0;
  for (const item of selectedNici) {
    qtyByRef.set(item.referencja, item.qty);
    totalSelectedSpools += item.qty;
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="thread-picker-title"
    >
      <div
        className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg max-h-[82vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h3 id="thread-picker-title" className="text-base font-semibold text-slate-900">
              Wybierz nici z katalogu
            </h3>
            {totalSelectedSpools > 0 && (
              <p className="text-xs text-emerald-700 font-medium mt-0.5">
                Wybrano łącznie: {totalSelectedSpools} szt.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            aria-label="Zamknij wybór nici"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-100">
          <div className="relative">
            <input
              type="text"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-autocomplete="list"
              data-form-type="other"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Wpisz min. 3 znaki (ref., kolor lub opis)..."
              className="w-full px-3 pr-10 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              autoFocus
            />
            {search && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-slate-700"
                aria-label="Wyczyść wyszukiwanie nici"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
          {loading ? (
            <div className="p-6 text-center text-sm text-slate-500">
              Ładowanie katalogu nici...
            </div>
          ) : search.trim().length < MIN_SEARCH_QUERY_LENGTH ? (
            <div className="p-6 text-center text-sm text-slate-500">
              Wpisz co najmniej 3 znaki (numer ref., kolor lub opis), aby wyszukać nici.
            </div>
          ) : threads.length === 0 ? (
            <div className="p-6 text-center text-sm text-slate-500">
              Brak pasujących nici w katalogu sklepu.
            </div>
          ) : (
            threads.map((n) => {
              const currentQty = qtyByRef.get(n.referencja) ?? 0;
              return (
                <div
                  key={n.id}
                  className={`px-4 sm:px-5 py-3 flex items-center justify-between gap-3 transition-colors ${
                    currentQty > 0 ? 'bg-emerald-50/40' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-mono-num font-semibold text-slate-900 flex items-center gap-1.5">
                      <span>{n.referencja}</span>
                      {n.kolor && (
                        <>
                          <span aria-hidden="true" className="text-slate-300">·</span>
                          <span className="font-sans font-medium text-slate-700">{n.kolor}</span>
                        </>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 truncate mt-0.5">{n.opis}</div>
                    {currentQty > 0 && (
                      <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 mt-0.5">
                        <Check className="w-3 h-3" />
                        <span>Dodano ({currentQty} szt.)</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <span className="text-xs font-mono-num font-semibold text-slate-800 whitespace-nowrap">
                      {formatPln(n.cena)}
                    </span>
                    {currentQty > 0 ? (
                      <div className="inline-flex items-center border border-emerald-600 rounded-lg overflow-hidden bg-white">
                        <button
                          type="button"
                          onClick={() => onUpdateThreadQty(n.referencja, currentQty - 1)}
                          className="w-9 h-9 flex items-center justify-center text-emerald-800 hover:bg-emerald-50 transition-colors"
                          aria-label={`Zmniejsz ilość nici ${n.referencja}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-7 text-center text-xs font-mono-num font-bold text-slate-900">
                          {currentQty}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateThreadQty(n.referencja, currentQty + 1)}
                          className="w-9 h-9 flex items-center justify-center text-emerald-800 hover:bg-emerald-50 transition-colors"
                          aria-label={`Zwiększ ilość nici ${n.referencja}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onAddThread(n)}
                        className="inline-flex items-center justify-center gap-1 min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Dodaj</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            {totalSelectedSpools > 0
              ? `Wybrano ${selectedNici.length} rodz. (${totalSelectedSpools} szt.)`
              : 'Kliknij „Dodaj”, aby dołączyć nici do wyceny'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            Gotowe
          </button>
        </div>
      </div>
    </div>
  );
}
