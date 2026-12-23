import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileDown,
  Loader2,
  LogIn,
  Pencil,
  Plus,
  Printer,
  Save,
  Share2,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';
import {
  BLUEPRINT_LIMITS,
  type CartProjectItem,
  type SavedProjectRecord,
  type StoreRecord,
} from '../types/domain';
import { formatLineItemQuantity, formatPln } from '../lib/quoteEngine';
import {
  getCartGrandTotal,
  odmianaProjekt,
  serializeCartForFirestore,
} from '../lib/cartHelpers';
import { buildCartShareText, shareOrCopyQuoteText } from '../lib/quoteShare';
import {
  extractTimestampMillis,
  findStoreProjectsByOrderNumber,
  saveProjectToStore,
} from '../services/firestoreService';
import { SaveProjectModal } from './SaveProjectModal';

interface ClientCartModalProps {
  store: StoreRecord;
  items: CartProjectItem[];
  initialOrderNumber?: string;
  uid: string | null;
  isAdmin?: boolean;
  canManageProjects: boolean;
  onUpdateLabel: (itemId: string, label: string) => void;
  onDuplicateItem?: (itemId: string) => void;
  onEditItem?: (item: CartProjectItem) => void;
  onRemoveItem: (itemId: string) => void;
  onClearCart: () => void;
  onOrderNumberChange?: (orderNumber: string | undefined) => void;
  onAddAnotherProject: () => void;
  onRequestLogin?: () => void;
  onClose: () => void;
}

export function ClientCartModal({
  store,
  items,
  initialOrderNumber,
  uid,
  isAdmin = false,
  canManageProjects,
  onUpdateLabel,
  onDuplicateItem,
  onEditItem,
  onRemoveItem,
  onClearCart,
  onOrderNumberChange,
  onAddAnotherProject,
  onRequestLogin,
  onClose,
}: ClientCartModalProps) {
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [confirmClear, setConfirmClear] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  // Save combined order state
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber || '');
  const [activeOrderNumber, setActiveOrderNumber] = useState<string | undefined>(initialOrderNumber);
  const [customerLabel, setCustomerLabel] = useState('');
  const [pickupDate, setPickupDate] = useState('');
  const [shareDone, setShareDone] = useState<'shared' | 'copied' | null>(null);
  const [saving, setSaving] = useState(false);
  const [justSavedOrder, setJustSavedOrder] = useState(false);
  const [duplicateMatches, setDuplicateMatches] = useState<SavedProjectRecord[] | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalFocusTrap(dialogRef, !saveModalOpen);

  useEffect(() => {
    if (initialOrderNumber) {
      setOrderNumber(initialOrderNumber);
      setActiveOrderNumber(initialOrderNumber);
    }
  }, [initialOrderNumber]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saveModalOpen && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saveModalOpen, saving]);

  const grandTotal = getCartGrandTotal(items);

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleExportCombinedPdf = async () => {
    if (items.length === 0 || exportingPdf) return;
    setExportingPdf(true);
    setFeedback(null);
    try {
      const { exportCartToPdf } = await import('../lib/pdfExport');
      await exportCartToPdf({
        storeName: store.nazwa,
        storeNumer: store.numer,
        orderNumber: activeOrderNumber,
        projects: items,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się wygenerować zbiorczego PDF.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintCombinedA4 = async () => {
    if (items.length === 0) return;
    const { printCartQuoteA4 } = await import('../lib/pdfExport');
    printCartQuoteA4();
  };

  const handleSaveCartOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) return;

    const cleanNum = orderNumber.trim();
    if (!BLUEPRINT_LIMITS.ORDER_NUMBER_REGEX.test(cleanNum)) {
      setFeedback({
        kind: 'error',
        text: 'Numer zlecenia musi składać się z dokładnie 6 cyfr (np. 482910).',
      });
      return;
    }

    const canModifyExisting = Boolean(canManageProjects && uid);
    if (!canModifyExisting || !uid) {
      setFeedback({
        kind: 'error',
        text: 'Zapisywanie zleceń w bazie wymaga zalogowania na konto sklepu lub administratora.',
      });
      return;
    }
    const effectiveUid = uid;

    setSaving(true);
    setFeedback(null);
    try {
      const isConfirmedDuplicate =
        duplicateMatches !== null &&
        duplicateMatches.length > 0 &&
        duplicateMatches[0].orderNumber === cleanNum;

      if (!isConfirmedDuplicate) {
        const existing = await findStoreProjectsByOrderNumber(store.id, cleanNum);
        if (existing.length > 0) {
          setDuplicateMatches(existing);
          setSaving(false);
          return;
        }
      }

      const serialized = serializeCartForFirestore(items);
      const enrichedFormData: Record<string, unknown> = {
        ...serialized.formData,
        workflowStatus: 'nowe',
      };
      if (customerLabel.trim()) {
        enrichedFormData.opisKlienta = customerLabel.trim().slice(0, 60);
      }
      if (/^\d{4}-\d{2}-\d{2}$/.test(pickupDate.trim())) {
        enrichedFormData.pickupDate = pickupDate.trim();
      }
      await saveProjectToStore({
        storeId: store.id,
        orderNumber: cleanNum,
        type: serialized.type,
        style: serialized.style,
        storeName: `${store.numer} ${store.nazwa}`,
        formData: enrichedFormData,
        lineItems: serialized.lineItems,
        totalAmount: serialized.totalAmount,
        uid: effectiveUid,
        isAdmin,
        canModifyExisting,
        replaceExistingProjects:
          isConfirmedDuplicate && duplicateMatches && canModifyExisting ? duplicateMatches : [],
      });

      const replacedOld = Boolean(isConfirmedDuplicate && duplicateMatches && canModifyExisting);

      setActiveOrderNumber(cleanNum);
      onOrderNumberChange?.(cleanNum);
      setDuplicateMatches(null);
      setSaveModalOpen(false);
      setJustSavedOrder(true);
      setFeedback({
        kind: 'success',
        text: replacedOld
          ? `Zastąpiono zlecenie zbiorcze #${cleanNum} (${items.length} ${odmianaProjekt(items.length)}) w bazie sklepu ${store.numer}.`
          : `Zapisano zlecenie zbiorcze #${cleanNum} (${items.length} ${odmianaProjekt(items.length)}) w bazie sklepu ${store.numer}.`,
      });
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const isPermErr = raw.includes('permission') || raw.includes('PERMISSION_DENIED');
      setFeedback({
        kind: 'error',
        text: isPermErr
          ? 'Brak uprawnień do zapisu w tym sklepie. Zaloguj się ponownie lub skontaktuj z administratorem.'
          : raw || 'Nie udało się zapisać zlecenia zbiorczego.',
      });
      setSaveModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  const duplicateInfo =
    duplicateMatches && duplicateMatches.length > 0
      ? {
          orderNumber: duplicateMatches[0].orderNumber,
          count: duplicateMatches.length,
          dateLabel: (() => {
            const ms = extractTimestampMillis(duplicateMatches[0].createdAt);
            return ms ? new Date(ms).toLocaleDateString('pl-PL') : 'dziś';
          })(),
        }
      : null;

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-2.5 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="client-cart-title"
    >
      <div
        ref={dialogRef}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
              <ShoppingCart className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 id="client-cart-title" className="text-base font-bold text-slate-900 truncate">
                  Koszyk zlecenia klienta
                </h2>
                {activeOrderNumber && (
                  <span className="font-mono-num text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                    #{activeOrderNumber}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 truncate">
                Sklep {store.numer} {store.nazwa} · {items.length} {odmianaProjekt(items.length)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {items.length > 0 && (
              confirmClear ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onClearCart();
                      setConfirmClear(false);
                      setActiveOrderNumber(undefined);
                      setOrderNumber('');
                    }}
                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                  >
                    Wyczyść wszystko
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-2 py-1.5 text-xs text-slate-600 bg-slate-100 rounded-lg"
                  >
                    Anuluj
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors"
                >
                  Wyczyść
                </button>
              )
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors"
              aria-label="Zamknij koszyk"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div
            role={feedback.kind === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`mx-4 sm:mx-6 mt-3 px-3.5 py-2.5 rounded-lg border text-xs flex flex-wrap items-center justify-between gap-2 ${
              feedback.kind === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <span className="flex-1 min-w-[180px]">{feedback.text}</span>
            <div className="flex items-center gap-2 shrink-0">
              {feedback.kind === 'success' && justSavedOrder && items.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onClearCart();
                    setActiveOrderNumber(undefined);
                    setOrderNumber('');
                    setCustomerLabel('');
                    setPickupDate('');
                    setJustSavedOrder(false);
                    setFeedback({
                      kind: 'success',
                      text: 'Koszyk wyczyszczony — możesz rozpocząć wycenę dla kolejnego klienta.',
                    });
                  }}
                  className="px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors whitespace-nowrap"
                >
                  Nowy klient (wyczyść)
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setFeedback(null);
                  setJustSavedOrder(false);
                }}
                className="p-0.5 shrink-0"
                aria-label="Zamknij komunikat"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3">
          {items.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <ShoppingCart className="w-10 h-10 text-slate-300 mx-auto" />
              <div className="text-sm font-semibold text-slate-800">
                Koszyk klienta jest pusty
              </div>
              <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
                Pojedynczy projekt możesz zapisać i wydrukować bezpośrednio w kalkulatorze. Gdy robisz kilka projektów dla jednego klienta (np. salon + sypialnia), kliknij <strong>„Do koszyka”</strong>, aby połączyć je w jedno zlecenie i zbiorczy PDF.
              </p>
              <button
                type="button"
                onClick={onAddAnotherProject}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
              >
                <Plus className="w-4 h-4" />
                <span>Przejdź do kalkulatora</span>
              </button>
            </div>
          ) : (
            items.map((item, idx) => {
              const isExpanded = Boolean(expandedIds[item.id]);
              const kindBadge =
                item.kind === 'niestandardowa'
                  ? 'Usługa niestandardowa'
                  : item.kind === 'poszewka'
                    ? 'Poszewka na suwak'
                    : item.kind === 'skracanie'
                      ? item.shorteningSide === 'gora'
                        ? `${item.type} · Skracanie od góry (${item.style})`
                        : `${item.type} · Skracanie od dołu`
                      : `${item.type} · ${item.style}`;

              return (
                <div
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
                >
                  <div className="p-3.5 sm:p-4 flex items-start gap-3">
                    <div className="w-7 h-7 rounded-lg bg-slate-900 text-white text-xs font-mono-num font-bold flex items-center justify-center shrink-0 mt-0.5">
                      #{idx + 1}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={item.label}
                          maxLength={80}
                          onChange={(e) => onUpdateLabel(item.id, e.target.value)}
                          placeholder="Nazwa projektu / pomieszczenia (np. Salon)"
                          className="text-sm font-bold text-slate-900 bg-slate-50 hover:bg-slate-100 focus:bg-white border border-transparent focus:border-emerald-500 rounded-md px-2 py-0.5 -ml-2 focus:outline-none min-w-[160px] flex-1 max-w-xs transition-colors"
                          title="Kliknij, aby nazwać pomieszczenie lub projekt (np. Salon, Sypialnia)"
                        />
                        <span className="text-[11px] font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                          {kindBadge}
                        </span>
                      </div>

                      {item.dimensionsSummary && (
                        <div className="text-xs text-slate-600 leading-snug">
                          {item.dimensionsSummary}
                        </div>
                      )}

                      {item.seamstressNotes && (
                        <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200/80 rounded-md px-2 py-1">
                          <strong>Uwagi:</strong> {item.seamstressNotes}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3 pt-0.5">
                        <button
                          type="button"
                          onClick={() => toggleExpand(item.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:text-emerald-900"
                        >
                          {isExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {isExpanded ? 'Ukryj pozycje' : `Pokaż pozycje (${item.lineItems.length})`}
                          </span>
                        </button>
                        {item.previewImageDataUrl && (
                          <span className="text-[11px] text-slate-400">
                            · Rysunek techniczny gotowy do PDF
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-2 shrink-0">
                      <div className="text-sm sm:text-base font-mono-num font-bold text-emerald-700 whitespace-nowrap">
                        {formatPln(item.totalAmount)}
                      </div>
                      <div className="flex items-center gap-0.5">
                        {onEditItem && (item.editDraft || item.kind === 'poszewka' || item.kind === 'niestandardowa') && (
                          <button
                            type="button"
                            onClick={() => onEditItem(item)}
                            className="p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-lg transition-colors"
                            title="Edytuj ten projekt w kalkulatorze"
                            aria-label={`Edytuj projekt ${item.label}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {onDuplicateItem && (
                          <button
                            type="button"
                            onClick={() => onDuplicateItem(item.id)}
                            className="p-1.5 text-slate-500 hover:text-sky-700 hover:bg-sky-50 rounded-lg transition-colors"
                            title="Duplikuj projekt (np. kolejne podobne okno)"
                            aria-label={`Duplikuj projekt ${item.label}`}
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                          title="Usuń ten projekt z koszyka"
                          aria-label={`Usuń projekt ${item.label}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-slate-50/70 px-3.5 sm:px-4 py-3 space-y-2.5">
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead>
                            <tr className="text-left text-[11px] text-slate-500 border-b border-slate-200">
                              <th className="py-1.5 pr-2 font-semibold">Ref.</th>
                              <th className="py-1.5 pr-2 font-semibold">Opis</th>
                              <th className="py-1.5 pr-2 text-right font-semibold">Cena</th>
                              <th className="py-1.5 pr-2 text-right font-semibold">Ilość</th>
                              <th className="py-1.5 text-right font-semibold">Wartość</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-200/60">
                            {item.lineItems.map((li) => (
                              <tr key={li.id}>
                                <td className="py-1.5 pr-2 font-mono-num text-slate-500 whitespace-nowrap">
                                  {li.referencja || '—'}
                                </td>
                                <td className="py-1.5 pr-2 text-slate-800">{li.opis}</td>
                                <td className="py-1.5 pr-2 text-right font-mono-num text-slate-600 whitespace-nowrap">
                                  {formatPln(li.cenaJednostkowa)}
                                </td>
                                <td className="py-1.5 pr-2 text-right font-mono-num text-slate-700 whitespace-nowrap">
                                  {formatLineItemQuantity(li)}
                                </td>
                                <td className="py-1.5 text-right font-mono-num font-semibold text-slate-900 whitespace-nowrap">
                                  {formatPln(li.suma)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {item.previewImageDataUrl && (
                        <div className="pt-1 flex justify-center">
                          <img
                            src={item.previewImageDataUrl}
                            alt={`Podgląd techniczny — ${item.label}`}
                            className="max-h-40 rounded-lg border border-slate-200 bg-white p-1.5 object-contain"
                          />
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-200 bg-slate-50 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="shrink-0">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">
                Łączna wartość zlecenia ({items.length} {odmianaProjekt(items.length)})
              </div>
              <div className="text-xl font-mono-num font-extrabold text-slate-900">
                {formatPln(grandTotal)}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onAddAnotherProject}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span>Dodaj projekt</span>
              </button>
              {canManageProjects && uid ? (
                <button
                  type="button"
                  onClick={() => {
                    setDuplicateMatches(null);
                    setOrderNumber(activeOrderNumber || '');
                    setSaveModalOpen(true);
                  }}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Save className="w-3.5 h-3.5 shrink-0" />
                  <span>Zapisz jako 1 zlecenie</span>
                </button>
              ) : onRequestLogin ? (
                <button
                  type="button"
                  onClick={onRequestLogin}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap"
                  title="Zaloguj się na konto sklepu, aby zapisać zlecenie w bazie"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  <span>Zaloguj, aby zapisać</span>
                </button>
              ) : null}
              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => void handleExportCombinedPdf()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
                title="Pobierz czarno-białe zbiorcze PDF (karty projektów + podsumowanie na końcu)"
              >
                {exportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <FileDown className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{exportingPdf ? 'Generuję PDF...' : 'Zbiorczy PDF'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const text = buildCartShareText({
                    storeNumer: store.numer,
                    storeName: store.nazwa,
                    orderNumber: activeOrderNumber,
                    items,
                    pickupDate: pickupDate || undefined,
                  });
                  void shareOrCopyQuoteText(text, `Koszyk wyceny #${activeOrderNumber || ''}`).then(
                    (res) => {
                      setShareDone(res);
                      window.setTimeout(() => setShareDone(null), 2400);
                    },
                    () => {
                      // User canceled share dialog
                    }
                  );
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
                title="Udostępnij lub skopiuj podsumowanie dla klienta (SMS / WhatsApp / e-mail)"
              >
                {shareDone ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                ) : (
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{shareDone === 'copied' ? 'Skopiowano' : shareDone === 'shared' ? 'Wysłano' : 'Udostępnij'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePrintCombinedA4()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap"
                title="Drukuj zbiorczą wycenę A4 (karty projektów + podsumowanie na końcu)"
              >
                <Printer className="w-3.5 h-3.5 shrink-0" />
                <span>Drukuj A4</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {saveModalOpen && (
        <SaveProjectModal
          orderNumber={orderNumber}
          onOrderNumberChange={(val) => {
            setOrderNumber(val);
            if (duplicateMatches) setDuplicateMatches(null);
          }}
          customerLabel={customerLabel}
          onCustomerLabelChange={setCustomerLabel}
          pickupDate={pickupDate}
          onPickupDateChange={setPickupDate}
          summaryText={`Koszyk: ${items.length} ${odmianaProjekt(items.length)} · Łącznie ${formatPln(grandTotal)}`}
          saving={saving}
          canReplaceExisting={Boolean(canManageProjects && uid)}
          duplicateInfo={duplicateInfo}
          onSubmit={(e) => void handleSaveCartOrder(e)}
          onClose={() => {
            setSaveModalOpen(false);
            setDuplicateMatches(null);
          }}
        />
      )}
    </div>
  );
}
