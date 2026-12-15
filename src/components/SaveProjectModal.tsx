import React, { useEffect } from 'react';
import { AlertTriangle, Check, X } from 'lucide-react';

interface DuplicateOrderInfo {
  orderNumber: string;
  count: number;
  dateLabel: string;
}

interface SaveProjectModalProps {
  orderNumber: string;
  onOrderNumberChange: (val: string) => void;
  saving: boolean;
  canReplaceExisting?: boolean;
  duplicateInfo?: DuplicateOrderInfo | null;
  onSubmit: (e: React.FormEvent) => void;
  onClose: () => void;
}

export function SaveProjectModal({
  orderNumber,
  onOrderNumberChange,
  saving,
  canReplaceExisting = true,
  duplicateInfo = null,
  onSubmit,
  onClose,
}: SaveProjectModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const isConfirmingReplace = Boolean(
    duplicateInfo && duplicateInfo.orderNumber === orderNumber
  );

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={() => {
        if (!saving) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-project-title"
    >
      <form
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 id="save-project-title" className="text-base font-semibold text-slate-900">
            Zapisz zlecenie w bazie sklepu
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            aria-label="Zamknij okno zapisu"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-xs text-slate-500 leading-relaxed">
          Podaj 6-cyfrowy numer zlecenia (np. z systemu sklepowego). Zlecenie zostanie zapisane wyłącznie w bazie wybranego sklepu.
        </p>
        <div>
          <label
            htmlFor="save-order-number"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Numer zlecenia (dokładnie 6 cyfr)
          </label>
          <input
            id="save-order-number"
            type="text"
            inputMode="numeric"
            maxLength={6}
            pattern="[0-9]{6}"
            required
            value={orderNumber}
            onChange={(e) => onOrderNumberChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="np. 482910"
            className="w-full px-3 py-2.5 text-base font-mono-num tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
            autoFocus
          />
        </div>

        {isConfirmingReplace && duplicateInfo && (
          <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 flex items-start gap-2.5 text-xs text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              Zlecenie nr <strong className="font-mono-num">#{duplicateInfo.orderNumber}</strong> już
              istnieje w tym sklepie (z dnia <strong>{duplicateInfo.dateLabel}</strong>
              {duplicateInfo.count > 1 ? `, ${duplicateInfo.count} wpisy` : ''}).{' '}
              {canReplaceExisting ? (
                <>
                  Kliknij <strong>„Zastąp zlecenie”</strong>, aby zapisać nową wycenę i zastąpić poprzednią wersję.
                </>
              ) : (
                <>
                  Kliknij <strong>„Zapisz nową wersję”</strong>, aby dodać zaktualizowany wpis (usuwanie starszych wersji wymaga logowania sklepu).
                </>
              )}
            </div>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="min-h-[40px] px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
          >
            Anuluj
          </button>
          <button
            type="submit"
            disabled={saving || orderNumber.length !== 6}
            className={`min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 rounded-lg transition-colors ${
              isConfirmingReplace
                ? 'bg-amber-600 hover:bg-amber-700'
                : 'bg-emerald-700 hover:bg-emerald-800'
            }`}
          >
            <Check className="w-4 h-4" />
            <span>
              {saving
                ? 'Zapisywanie...'
                : isConfirmingReplace
                  ? canReplaceExisting
                    ? 'Zastąp zlecenie'
                    : 'Zapisz nową wersję'
                  : 'Zapisz zlecenie'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
