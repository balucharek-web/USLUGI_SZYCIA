import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Clock,
  FileDown,
  FolderOpen,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { SavedProjectRecord, StoreRecord } from '../types/domain';
import {
  archiveStoreProject,
  deleteStoreProject,
  extractTimestampMillis,
  listStoreProjects,
} from '../services/firestoreService';
import { formatPln } from '../lib/quoteEngine';
import { restoreSavedLineItem } from '../lib/savedProjectRestore';
import {
  isSavedCartProject,
  odmianaProjekt,
  restoreCartFromSavedProject,
} from '../lib/cartHelpers';

const SIX_MONTHS_MS = 180 * 24 * 60 * 60 * 1000;

interface SavedProjectsModalProps {
  store: StoreRecord;
  uid: string | null;
  isAdmin: boolean;
  canManage: boolean;
  onClose: () => void;
  onLoadProject: (project: SavedProjectRecord) => void;
}

export function SavedProjectsModal({
  store,
  uid,
  isAdmin,
  canManage,
  onClose,
  onLoadProject,
}: SavedProjectsModalProps) {
  const [projects, setProjects] = useState<SavedProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const list = await listStoreProjects(store.id);
      setProjects(list);
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      if (rawMsg.includes('Missing or insufficient permissions') || rawMsg.includes('permission-denied')) {
        setErrorMsg(
          'Brak uprawnień w bazie Firebase (uslugi-szycia) — opublikuj zaktualizowany plik firestore.rules w Firebase Console (Firestore → Rules → Publish), aby odblokować projekty bez logowania.'
        );
      } else {
        setErrorMsg(rawMsg || 'Nie udało się pobrać listy projektów.');
      }
    } finally {
      setLoading(false);
    }
  }, [store.id]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => {
      const isCartOrder = isSavedCartProject(p);
      const isCustom = p.formData?.tryb === 'niestandardowa';
      const isShortening = p.formData?.tryb === 'skracanie';
      const isPillowcase = p.formData?.tryb === 'poszewka';
      const cartText = isCartOrder
        ? `koszyk klienta zbiorcze ${
            Array.isArray(p.formData?.cartProjects)
              ? (p.formData.cartProjects as Array<Record<string, unknown>>)
                  .map((c) => `${String(c.label ?? '')} ${String(c.dimensionsSummary ?? '')}`)
                  .join(' ')
              : ''
          }`.toLowerCase()
        : '';
      const customText = isCustom
        ? `usługa niestandardowa ${String(p.formData?.customTitle ?? '')} ${String(p.formData?.customDimensions ?? '')}`.toLowerCase()
        : '';
      const pillowText = isPillowcase
        ? `poszewka na suwak ${String(p.formData?.szerokosc ?? '')}x${String(p.formData?.wysokosc ?? '')}`.toLowerCase()
        : '';
      const sideText =
        isShortening
          ? p.formData?.kierunekSkracania === 'gora'
            ? 'skracanie od góry'
            : 'skracanie od dołu'
          : '';
      return (
        p.orderNumber.includes(q) ||
        p.type.toLowerCase().includes(q) ||
        p.style.toLowerCase().includes(q) ||
        cartText.includes(q) ||
        sideText.includes(q) ||
        customText.includes(q) ||
        pillowText.includes(q) ||
        String(p.formData?.uwagiKrawcowej ?? '').toLowerCase().includes(q)
      );
    });
  }, [projects, search]);

  const handleArchive = async (p: SavedProjectRecord) => {
    try {
      await archiveStoreProject(store.id, p.id);
      setProjects((prev) =>
        prev.map((x) => (x.id === p.id ? { ...x, status: 'archived' } : x))
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Błąd archiwizacji projektu.');
    }
  };

  const handleDelete = async (p: SavedProjectRecord) => {
    try {
      await deleteStoreProject(store.id, p.id);
      setProjects((prev) => prev.filter((x) => x.id !== p.id));
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Błąd usuwania projektu.');
    }
  };

  const handleExportPdf = async (p: SavedProjectRecord) => {
    if (isSavedCartProject(p)) {
      const { exportCartToPdf } = await import('../lib/pdfExport');
      const restoredCart = restoreCartFromSavedProject(p);
      await exportCartToPdf({
        storeName: store.nazwa,
        storeNumer: store.numer,
        orderNumber: p.orderNumber,
        projects: restoredCart,
      });
      return;
    }

    const isCustom = p.formData?.tryb === 'niestandardowa';
    const isPillowcase = p.formData?.tryb === 'poszewka';
    const notes = String(p.formData?.uwagiKrawcowej ?? '').trim();

    if (isCustom) {
      const { exportCustomQuoteToPdf } = await import('../lib/pdfExport');
      const sketchUrl =
        typeof p.formData?.sketchImageDataUrl === 'string' &&
        p.formData.sketchImageDataUrl.startsWith('data:image/')
          ? p.formData.sketchImageDataUrl
          : null;
      await exportCustomQuoteToPdf({
        storeName: store.nazwa,
        storeNumer: store.numer,
        orderNumber: p.orderNumber,
        title: String(p.formData?.customTitle ?? '').trim() || 'Usługa krawiecka niestandardowa',
        dimensionsText: String(p.formData?.customDimensions ?? '').trim() || undefined,
        quantity: Math.max(1, Math.round(Number(p.formData?.iloscZamowienia) || 1)),
        seamstressNotes: notes || undefined,
        items: p.lineItems.map((li, idx) => restoreSavedLineItem(li, idx, 'pdf', false)),
        totalAmount: p.totalAmount,
        sketchImageUrl: sketchUrl,
      });
      return;
    }

    if (isPillowcase) {
      const { exportQuoteToPdf } = await import('../lib/pdfExport');
      const w = String(p.formData?.szerokosc ?? '—');
      const h = String(p.formData?.wysokosc ?? '—');
      const sideLabel = p.formData?.stronaSuwaka === 'bok' ? 'z boku' : 'na dole';
      const qty = Math.max(1, Math.round(Number(p.formData?.iloscZamowienia) || 1));
      await exportQuoteToPdf({
        storeName: store.nazwa,
        storeNumer: store.numer,
        orderNumber: p.orderNumber,
        type: 'Zasłony',
        style: 'Żabki',
        customHeaderBadge: 'USŁUGA SZYCIA — POSZEWKA NA SUWAK',
        customConfigTitle: `Konfiguracja: Poszewka na suwak · ${w} × ${h} cm`,
        customFilePrefix: `poszewka_${w}x${h}`,
        dimensionsSummary: `Rozmiar gotowy: ${w} × ${h} cm · Suwak: ${sideLabel} · Ilość: ${qty} szt.`,
        seamstressNotes: notes || undefined,
        items: p.lineItems.map((li, idx) => restoreSavedLineItem(li, idx, 'pdf', false)),
        totalAmount: p.totalAmount,
      });
      return;
    }

    const { exportQuoteToPdf } = await import('../lib/pdfExport');
    const isShortening = p.formData?.tryb === 'skracanie';
    const shorteningSide = p.formData?.kierunekSkracania === 'gora' ? 'gora' : 'dol';
    const summaryParts: string[] = [];
    if (isShortening) {
      summaryParts.push(
        `Skracanie gotowca: ${shorteningSide === 'gora' ? 'od góry (nowe zawieszenie)' : 'od dołu'}`
      );
    }
    summaryParts.push(
      `Szerokość: ${String(p.formData?.szerokosc ?? '—')} cm`,
      `${isShortening ? 'Wysokość docelowa' : 'Wysokość'}: ${String(p.formData?.wysokosc ?? '—')} cm`
    );
    if ((!isShortening || shorteningSide === 'gora') && p.style === 'Kółka' && p.formData?.pomiarKolka === 'drazek') {
      summaryParts.push('Pomiar: od góry drążka (+3 cm nad rurką)');
    }
    await exportQuoteToPdf({
      storeName: store.nazwa,
      storeNumer: store.numer,
      orderNumber: p.orderNumber,
      type: p.type,
      style: p.style,
      mode: isShortening ? 'skracanie' : 'szycie',
      shorteningSide,
      dimensionsSummary: summaryParts.join(' · '),
      seamstressNotes: notes || undefined,
      items: p.lineItems.map((li, idx) => restoreSavedLineItem(li, idx, 'pdf', false)),
      totalAmount: p.totalAmount,
    });
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="saved-projects-title"
    >
      <div
        className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 id="saved-projects-title" className="text-base font-bold text-slate-900">
              Zapisane projekty — Sklep {store.numer} {store.nazwa}
            </h2>
            <p className="text-xs text-slate-500">
              {canManage
                ? 'Wyłącznie zlecenia tego sklepu · Starsze niż 6 miesięcy oznaczane są do archiwizacji'
                : 'Wyłącznie zlecenia tego sklepu · Archiwizacja i usuwanie wymagają logowania sklepu'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors"
            aria-label="Zamknij zapisane projekty"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 py-3 border-b border-slate-100 flex items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Szukaj po 6-cyfrowym numerze zlecenia lub stylu..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <span className="text-xs font-mono-num text-slate-500 whitespace-nowrap">
            {filtered.length} zleceń
          </span>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-3 px-3 py-2 text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
            {errorMsg}
          </div>
        )}

        <div className="overflow-y-auto flex-1 divide-y divide-slate-100">
          {loading ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Wczytywanie projektów...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <FolderOpen className="w-8 h-8 text-slate-300 mx-auto" />
              <div className="text-sm font-medium text-slate-700">Brak zapisanych zleceń</div>
              <p className="text-xs text-slate-500">
                Oblicz wycenę w kalkulatorze i kliknij „Zapisz zlecenie”, aby pojawiło się na tej liście.
              </p>
            </div>
          ) : (
            filtered.map((p) => {
              const createdMs = extractTimestampMillis(p.createdAt);
              const isOlderThan6Months = createdMs > 0 && Date.now() - createdMs > SIX_MONTHS_MS;
              const dateLabel = createdMs
                ? new Date(createdMs).toLocaleDateString('pl-PL')
                : 'Dziś';
              const canArchive = canManage && p.status !== 'archived';
              const canDelete =
                canManage &&
                (isAdmin ||
                  (Boolean(uid) &&
                    (p.createdBy === uid || p.createdBy === 'kiosk') &&
                    p.status !== 'archived'));

              const isCartOrder = isSavedCartProject(p);
              const cartCountVal = Number(p.formData?.projectCount) || (Array.isArray(p.formData?.cartProjects) ? p.formData.cartProjects.length : 1);
              const isCustom = p.formData?.tryb === 'niestandardowa';
              const isPillowcase = p.formData?.tryb === 'poszewka';
              const customTitle = String(p.formData?.customTitle ?? '').trim();
              const isShortening = p.formData?.tryb === 'skracanie';
              const shorteningSide = p.formData?.kierunekSkracania === 'gora' ? 'gora' : 'dol';

              return (
                <div
                  key={p.id}
                  className="px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-num text-sm font-bold text-slate-900">
                        #{p.orderNumber}
                      </span>
                      {isCartOrder ? (
                        <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                          Koszyk klienta · {cartCountVal} {odmianaProjekt(cartCountVal)}
                        </span>
                      ) : (
                        <span className="text-xs font-medium text-slate-700">
                          {isCustom
                            ? `Usługa niestandardowa${customTitle ? ` · ${customTitle}` : ''}`
                            : isPillowcase
                              ? `Poszewka na suwak · ${String(p.formData?.szerokosc ?? '—')}×${String(p.formData?.wysokosc ?? '—')} cm`
                              : isShortening
                                ? shorteningSide === 'gora'
                                  ? `${p.type} · Skracanie od góry (${p.style})`
                                  : `${p.type} · Skracanie od dołu`
                                : `${p.type} · ${p.style}`}
                        </span>
                      )}
                      {p.status === 'archived' && (
                        <span className="text-[11px] font-medium text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                          Zarchiwizowane
                        </span>
                      )}
                      {isOlderThan6Months && p.status !== 'archived' && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded">
                          <Clock className="w-3 h-3" />
                          &gt; 6 mies.
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">
                      Data: {dateLabel} · Pozycji: {p.lineItems.length} · Wartość:{' '}
                      <strong className="font-mono-num text-emerald-700">
                        {formatPln(p.totalAmount)}
                      </strong>
                    </div>
                    {typeof p.formData?.uwagiKrawcowej === 'string' &&
                      p.formData.uwagiKrawcowej.trim() !== '' && (
                        <div className="text-[11px] text-amber-900 bg-amber-50/80 border border-amber-200/70 rounded px-2 py-0.5 truncate max-w-md">
                          Uwagi: {p.formData.uwagiKrawcowej.trim()}
                        </div>
                      )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        onLoadProject(p);
                        onClose();
                      }}
                      className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-lg transition-colors"
                    >
                      Otwórz
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExportPdf(p)}
                      className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg"
                      title="Pobierz PDF"
                    >
                      <FileDown className="w-4 h-4" />
                    </button>
                    {canArchive && (
                      <button
                        type="button"
                        onClick={() => void handleArchive(p)}
                        className="p-1.5 text-slate-600 hover:text-amber-700 hover:bg-amber-50 rounded-lg"
                        title="Archiwizuj"
                      >
                        <Archive className="w-4 h-4" />
                      </button>
                    )}
                    {canDelete && (
                      confirmDeleteId === p.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDelete(p)}
                            className="px-2 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded"
                          >
                            Potwierdź
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1 text-xs text-slate-600 bg-slate-100 rounded"
                          >
                            Nie
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(p.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg"
                          title="Usuń zlecenie"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
