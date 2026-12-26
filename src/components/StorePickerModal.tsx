import { useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Check, LogIn, Search, ShieldCheck, X } from 'lucide-react';
import type { StoreRecord } from '../types/domain';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';

interface StorePickerModalProps {
  stores: StoreRecord[];
  selectedStoreId: string;
  loading: boolean;
  canClose: boolean;
  isAuthenticated?: boolean;
  userLabel?: string | null;
  onSelectStore: (store: StoreRecord) => void;
  onClose: () => void;
  onOpenLogin: () => void;
}

export function StorePickerModal({
  stores,
  selectedStoreId,
  loading,
  canClose,
  isAuthenticated = false,
  userLabel,
  onSelectStore,
  onClose,
  onOpenLogin,
}: StorePickerModalProps) {
  const [query, setQuery] = useState('');
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalFocusTrap(dialogRef, true);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return stores;
    return stores.filter(
      (s) => s.numer.toLowerCase().includes(q) || s.nazwa.toLowerCase().includes(q)
    );
  }, [stores, query]);

  useEffect(() => {
    if (!canClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canClose, onClose]);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => {
        if (canClose) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="store-picker-title"
    >
      <div
        ref={dialogRef}
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="./ico-192.png"
              alt="Szycie+"
              className="w-10 h-10 rounded-xl border border-slate-200 shrink-0"
            />
            <div>
              <h2 id="store-picker-title" className="text-lg font-bold text-slate-900 tracking-tight">
                Wybierz swój sklep
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Wybór zostanie zapamiętany na stałe i załaduje katalog oraz cennik wybranego sklepu.
              </p>
            </div>
          </div>
          {canClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
              aria-label="Zamknij"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Search */}
        <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Szukaj po numerze sklepu lub mieście (np. 038, Mikołów)..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              autoFocus
            />
          </div>
        </div>

        {/* Store Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Wczytywanie listy sklepów z bazy danych...
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <Building2 className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-medium text-slate-700">
                {stores.length === 0
                  ? 'Brak aktywnych sklepów w bazie.'
                  : 'Nie znaleziono sklepu pasującego do wyszukiwania.'}
              </div>
              {stores.length === 0 && (
                <p className="text-xs text-slate-500">
                  Zaloguj się jako administrator, aby załadować sklepy do bazy danych.
                </p>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {filtered.map((store) => {
                const isSelected = store.id === selectedStoreId;
                return (
                  <button
                    key={store.id}
                    type="button"
                    onClick={() => onSelectStore(store)}
                    className={`group text-left p-3.5 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                      isSelected
                        ? 'bg-emerald-50 border-emerald-600 ring-1 ring-emerald-600'
                        : 'bg-white border-slate-200 hover:border-emerald-500 hover:bg-emerald-50/40'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`px-2 py-1 rounded-md font-mono-num text-xs font-bold shrink-0 ${
                          isSelected
                            ? 'bg-emerald-700 text-white'
                            : 'bg-slate-100 text-slate-800 group-hover:bg-emerald-700 group-hover:text-white'
                        }`}
                      >
                        {store.numer}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {store.nazwa}
                      </span>
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-emerald-700 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <span className="text-xs text-slate-500">
            Wybrany sklep możesz zmienić w każdej chwili.
          </span>
          {isAuthenticated ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{userLabel ? `Zalogowano: ${userLabel}` : 'Zalogowano'}</span>
            </span>
          ) : (
            <button
              type="button"
              onClick={onOpenLogin}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-900 whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Zaloguj się</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
