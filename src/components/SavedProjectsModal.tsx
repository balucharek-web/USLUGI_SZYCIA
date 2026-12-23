import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  Calendar,
  Check,
  Clock,
  FileDown,
  FolderOpen,
  Loader2,
  Search,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import type { SavedProjectRecord, StoreProduct, StoreRecord } from '../types/domain';
import {
  archiveStoreProject,
  bulkArchiveStoreProjects,
  deleteStoreProject,
  extractTimestampMillis,
  listStoreProjects,
  updateStoreProjectWorkflowAdmin,
} from '../services/firestoreService';
import { formatPln } from '../lib/quoteEngine';
import {
  isSavedCartProject,
  odmianaProjekt,
  restoreCartFromSavedProject,
} from '../lib/cartHelpers';
import {
  filterAndSortProjects,
  formatPickupDatePl,
  getProjectCustomerLabel,
  getProjectPickupDate,
  getProjectWorkflowStatus,
  isProjectOlderThanSixMonths,
  WORKFLOW_STATUS_META,
  type OrderWorkflowStatus,
  type SavedProjectFilterId,
  type SavedProjectSortId,
} from '../lib/orderWorkflow';
import { buildSavedProjectShareText, shareOrCopyQuoteText } from '../lib/quoteShare';
import { restoreSavedLineItem } from '../lib/savedProjectRestore';
import {
  buildPreviewFromCartItem,
  buildPreviewFromSavedProject,
  type ReconstructedProjectPreview,
} from '../lib/savedProjectPreview';
import { getEyeletGatheredRangeCm, getTapeGatheredWidthCm, isDualPrintCurtainConfig } from '../lib/tailorChecks';
import {
  SavedProjectSvgRenderer,
  type CapturedPreviewItem,
} from './SavedProjectSvgRenderer';
import { useModalFocusTrap } from '../hooks/useModalFocusTrap';

interface SavedProjectsModalProps {
  store: StoreRecord;
  products?: StoreProduct[];
  uid: string | null;
  isAdmin?: boolean;
  canManage: boolean;
  onLoadProject: (project: SavedProjectRecord) => void;
  onClose: () => void;
}

const FILTER_CHIPS: Array<{ id: SavedProjectFilterId; label: string }> = [
  { id: 'all', label: 'Wszystkie' },
  { id: 'active', label: 'Aktywne' },
  { id: 'w_szyciu', label: 'W szyciu' },
  { id: 'gotowe', label: 'Gotowe' },
  { id: 'archived', label: 'Zarchiwizowane' },
  { id: 'older_6m', label: '> 6 mies.' },
  { id: 'cart', label: 'Koszyk' },
  { id: 'pillowcase', label: 'Poszewka' },
  { id: 'custom', label: 'Niestandardowa' },
];

export function SavedProjectsModal({
  store,
  products = [],
  uid,
  isAdmin = false,
  canManage,
  onLoadProject,
  onClose,
}: SavedProjectsModalProps) {
  const [projects, setProjects] = useState<SavedProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<SavedProjectFilterId>('all');
  const [sort, setSort] = useState<SavedProjectSortId>('newest');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmBulkArchive, setConfirmBulkArchive] = useState(false);
  const [bulkArchiving, setBulkArchiving] = useState(false);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  const [sharedProjectId, setSharedProjectId] = useState<string | null>(null);
  const [exportingProjectId, setExportingProjectId] = useState<string | null>(null);
  const [pendingPdfJob, setPendingPdfJob] = useState<{
    project: SavedProjectRecord;
    items: Array<{ id: string; preview: ReconstructedProjectPreview | null }>;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  useModalFocusTrap(dialogRef, true);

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
          'Brak uprawnień do odczytu zleceń tego sklepu. Zaloguj się na konto sklepu lub skontaktuj z administratorem.'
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

  useEffect(() => {
    if (!pendingPdfJob) return;
    const safetyTimer = window.setTimeout(() => {
      setPendingPdfJob(null);
      setExportingProjectId(null);
      setErrorMsg('Przekroczono czas przygotowania rysunku do PDF. Spróbuj ponownie.');
    }, 12_000);
    return () => window.clearTimeout(safetyTimer);
  }, [pendingPdfJob]);

  const olderThanSixMonthsProjects = useMemo(
    () => projects.filter((p) => isProjectOlderThanSixMonths(p)),
    [projects]
  );

  const filtered = useMemo(
    () => filterAndSortProjects(projects, { search, filter, sort }),
    [projects, search, filter, sort]
  );

  const handleArchive = async (p: SavedProjectRecord) => {
    setErrorMsg(null);
    try {
      await archiveStoreProject(store.id, p.id);
      setProjects((prev) =>
        prev.map((x) => (x.id === p.id ? { ...x, status: 'archived' } : x))
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się zarchiwizować zlecenia.');
    }
  };

  const handleBulkArchiveOld = async () => {
    if (!canManage || olderThanSixMonthsProjects.length === 0) return;
    setBulkArchiving(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const ids = olderThanSixMonthsProjects.map((p) => p.id);
      const count = await bulkArchiveStoreProjects(store.id, ids);
      const idSet = new Set(ids);
      setProjects((prev) =>
        prev.map((x) => (idSet.has(x.id) ? { ...x, status: 'archived' } : x))
      );
      setConfirmBulkArchive(false);
      setInfoMsg(`Zarchiwizowano ${count} zleceń starszych niż 6 miesięcy.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się zbiorczo zarchiwizować zleceń.');
    } finally {
      setBulkArchiving(false);
    }
  };

  const handleWorkflowChange = async (p: SavedProjectRecord, nextStatus: OrderWorkflowStatus) => {
    if (!isAdmin) return;
    setUpdatingStatusId(p.id);
    setErrorMsg(null);
    try {
      const nextFormData = await updateStoreProjectWorkflowAdmin({
        storeId: store.id,
        projectId: p.id,
        currentFormData: p.formData || {},
        workflowStatus: nextStatus,
      });
      setProjects((prev) =>
        prev.map((x) => (x.id === p.id ? { ...x, formData: nextFormData } : x))
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się zmienić statusu realizacji.');
    } finally {
      setUpdatingStatusId(null);
    }
  };

  const handleDelete = async (p: SavedProjectRecord) => {
    setErrorMsg(null);
    try {
      await deleteStoreProject(store.id, p.id);
      setProjects((prev) => prev.filter((x) => x.id !== p.id));
      setConfirmDeleteId(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Nie udało się usunąć zlecenia.');
    }
  };

  const handleShare = async (p: SavedProjectRecord) => {
    const text = buildSavedProjectShareText(p);
    try {
      await shareOrCopyQuoteText(text, `Zlecenie #${p.orderNumber}`);
      setSharedProjectId(p.id);
      window.setTimeout(() => setSharedProjectId(null), 2200);
    } catch {
      // User canceled Web Share dialog
    }
  };

  const runPdfExportWithCaptured = useCallback(
    async (p: SavedProjectRecord, captured: Record<string, CapturedPreviewItem>) => {
      try {
        const { exportCartToPdf, exportQuoteToPdf } = await import('../lib/pdfExport');

        if (isSavedCartProject(p)) {
          const restoredProjects = restoreCartFromSavedProject(p).map((proj, idx) => {
            const cap = captured[`cart_${idx}`];
            return {
              ...proj,
              previewImageDataUrl: cap?.flatDataUrl ?? proj.previewImageDataUrl ?? null,
              clientPreviewImageDataUrl:
                cap?.gatheredDataUrl ?? proj.clientPreviewImageDataUrl ?? null,
            };
          });
          await exportCartToPdf({
            storeName: store.nazwa,
            storeNumer: store.numer,
            orderNumber: p.orderNumber,
            projects: restoredProjects,
          });
          return;
        }

        const isCustom = p.formData?.tryb === 'niestandardowa';
        const isPillowcase = p.formData?.tryb === 'poszewka';
        const isShortening = p.formData?.tryb === 'skracanie';
        const shorteningSide = p.formData?.kierunekSkracania === 'gora' ? 'gora' : 'dol';
        const notes = String(p.formData?.uwagiKrawcowej ?? '').trim();
        const cap = captured.single;

        if (isCustom) {
          const title = String(p.formData?.customTitle ?? '').trim();
          const dims = String(p.formData?.customDimensions ?? '').trim();
          const customNote = String(p.formData?.customDescription ?? '').trim();
          const qty = Math.max(1, Number(p.formData?.iloscZamowienia) || 1);
          await exportQuoteToPdf({
            storeName: store.nazwa,
            storeNumer: store.numer,
            orderNumber: p.orderNumber,
            type: p.type,
            style: p.style,
            customHeaderBadge: 'USŁUGA NIESTANDARDOWA',
            customConfigTitle: title || 'Usługa niestandardowa',
            customFilePrefix: 'niestandardowa',
            dimensionsSummary: [title, dims, `Ilość: ${qty} szt.`].filter(Boolean).join(' · '),
            seamstressNotes: [customNote, notes].filter(Boolean).join('\n') || undefined,
            items: p.lineItems.map((li, idx) => restoreSavedLineItem(li, idx, 'saved', true)),
            totalAmount: p.totalAmount,
            svgElement: null,
          });
          return;
        }

        if (isPillowcase) {
          const w = Number(p.formData?.szerokosc) || 40;
          const h = Number(p.formData?.wysokosc) || 40;
          const qty = Math.max(1, Number(p.formData?.iloscZamowienia) || 1);
          await exportQuoteToPdf({
            storeName: store.nazwa,
            storeNumer: store.numer,
            orderNumber: p.orderNumber,
            type: p.type,
            style: p.style,
            customHeaderBadge: 'USŁUGA SZYCIA — POSZEWKA NA SUWAK',
            customConfigTitle: `Konfiguracja: Poszewka na suwak · ${w} × ${h} cm`,
            customFilePrefix: `poszewka_${w}x${h}`,
            dimensionsSummary: `Wymiary gotowej poszewki: ${w} × ${h} cm · Ilość: ${qty} szt.`,
            seamstressNotes: notes || undefined,
            items: p.lineItems.map((li, idx) => restoreSavedLineItem(li, idx, 'saved', false)),
            totalAmount: p.totalAmount,
            svgElement: cap?.flatSvg ?? null,
          });
          return;
        }

        const isDual = isDualPrintCurtainConfig(
          p.type,
          p.style,
          isShortening ? 'skracanie' : 'szycie'
        );
        const flatWidth = Number(p.formData?.szerokosc) || 0;
        const gatheredRange = isDual ? getEyeletGatheredRangeCm(flatWidth) : null;
        const reconstructed = buildPreviewFromSavedProject(p, products);
        const tapeRatio =
          reconstructed?.kind === 'curtain'
            ? Number(reconstructed.form.selectedTasmaMarszczaca?.marszczenie) || 2
            : 2;
        const tapeGatheredCm =
          isDual && p.style === 'Taśma'
            ? getTapeGatheredWidthCm(flatWidth, tapeRatio)
            : 0;

        const summary =
          p.formData?.szerokosc && p.formData?.wysokosc
            ? isShortening
              ? `Gotowy produkt: ${String(p.formData.szerokosc)} × ${String(p.formData.wysokosc)} cm${
                  shorteningSide === 'gora'
                    ? ` · Skracanie od góry (${p.style})`
                    : ' · Skracanie od dołu'
                }`
              : isDual && p.style === 'Taśma' && tapeGatheredCm > 0
                ? `Szerokość (na płasko): ${String(p.formData.szerokosc)} cm (po zmarszczeniu ok. ${tapeGatheredCm} cm) · Wysokość: ${String(p.formData.wysokosc)} cm`
                : isDual && gatheredRange
                  ? `Szerokość (na płasko): ${String(p.formData.szerokosc)} cm (po zmarszczeniu ok. ${gatheredRange.minCm}–${gatheredRange.maxCm} cm) · Wysokość: ${String(p.formData.wysokosc)} cm`
                  : `Szerokość: ${String(p.formData.szerokosc)} cm · Wysokość: ${String(p.formData.wysokosc)} cm`
            : `${p.type} · ${p.style}`;

        await exportQuoteToPdf({
          storeName: store.nazwa,
          storeNumer: store.numer,
          orderNumber: p.orderNumber,
          type: p.type,
          style: p.style,
          mode: isShortening ? 'skracanie' : 'szycie',
          shorteningSide,
          dimensionsSummary: summary,
          seamstressNotes: notes || undefined,
          items: p.lineItems.map((li, idx) => restoreSavedLineItem(li, idx, 'saved', false)),
          totalAmount: p.totalAmount,
          svgElement: cap?.flatSvg ?? null,
          gatheredSvgElement: isDual ? cap?.gatheredSvg ?? null : null,
          flatCaption:
            isDual && flatWidth > 0
              ? `WIZUALIZACJA DLA KRAWCOWEJ — NA PŁASKO (${flatWidth} cm)`
              : undefined,
          gatheredCaption:
            isDual && p.style === 'Taśma' && tapeGatheredCm > 0
              ? `WIZUALIZACJA DLA KLIENTA — PO ZMARSZCZENIU (OK. ${tapeGatheredCm} cm)`
              : isDual && gatheredRange && gatheredRange.minCm > 0
                ? `WIZUALIZACJA DLA KLIENTA — PO ZMARSZCZENIU (OK. ${gatheredRange.minCm}–${gatheredRange.maxCm} cm)`
                : undefined,
        });
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Nie udało się wygenerować pliku PDF.'
        );
      } finally {
        setPendingPdfJob(null);
        setExportingProjectId(null);
      }
    },
    [products, store.nazwa, store.numer]
  );

  const handleExportPdf = async (p: SavedProjectRecord) => {
    if (exportingProjectId) return;
    setExportingProjectId(p.id);
    setErrorMsg(null);

    if (isSavedCartProject(p)) {
      const restored = restoreCartFromSavedProject(p);
      const items = restored.map((proj, idx) => ({
        id: `cart_${idx}`,
        preview: buildPreviewFromCartItem(proj, products),
      }));
      if (items.some((x) => x.preview !== null)) {
        setPendingPdfJob({ project: p, items });
        return;
      }
      await runPdfExportWithCaptured(p, {});
      return;
    }

    const preview = buildPreviewFromSavedProject(p, products);
    if (preview) {
      setPendingPdfJob({ project: p, items: [{ id: 'single', preview }] });
      return;
    }
    await runPdfExportWithCaptured(p, {});
  };

  return (
    <div
      className="no-print fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="saved-projects-title"
    >
      <div
        ref={dialogRef}
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <div>
            <h2 id="saved-projects-title" className="text-base font-bold text-slate-900">
              Zapisane projekty — Sklep {store.numer} {store.nazwa}
            </h2>
            <p className="text-xs text-slate-500">
              {canManage
                ? 'Filtruj, sortuj i archiwizuj zlecenia sklepu · Starsze niż 6 miesięcy oznaczane są do archiwizacji'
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

        {/* Search, Sort & Filter Chips */}
        <div className="px-5 sm:px-6 py-3 border-b border-slate-100 space-y-2.5 bg-slate-50/40 shrink-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Szukaj po numerze, stylu, etykiecie lub uwagach..."
                className="w-full pl-9 pr-3 py-1.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
              />
            </div>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value as SavedProjectSortId)}
              aria-label="Sortowanie zleceń"
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
            >
              <option value="newest">Najnowsze</option>
              <option value="oldest">Najstarsze</option>
              <option value="amount_desc">Kwota (malejąco)</option>
              <option value="amount_asc">Kwota (rosnąco)</option>
              <option value="order_number">Nr zlecenia</option>
            </select>

            <span className="text-xs font-mono-num text-slate-500 whitespace-nowrap">
              {filtered.length} / {projects.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {FILTER_CHIPS.map((chip) => {
                const active = filter === chip.id;
                const count =
                  chip.id === 'older_6m' ? olderThanSixMonthsProjects.length : null;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => setFilter(chip.id)}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {chip.label}
                    {count !== null && count > 0 ? ` (${count})` : ''}
                  </button>
                );
              })}
            </div>

            {canManage && olderThanSixMonthsProjects.length > 0 && (
              confirmBulkArchive ? (
                <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-300 rounded-lg px-2 py-1">
                  <span className="text-[11px] font-semibold text-amber-950">
                    Zarchiwizować {olderThanSixMonthsProjects.length} starych?
                  </span>
                  <button
                    type="button"
                    disabled={bulkArchiving}
                    onClick={() => void handleBulkArchiveOld()}
                    className="px-2 py-0.5 text-[11px] font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded"
                  >
                    {bulkArchiving ? '...' : 'Tak'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBulkArchive(false)}
                    className="px-2 py-0.5 text-[11px] text-slate-700 bg-white border border-slate-200 rounded"
                  >
                    Nie
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmBulkArchive(true)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Archive className="w-3 h-3" />
                  <span>Archiwizuj &gt; 6 mies. ({olderThanSixMonthsProjects.length})</span>
                </button>
              )
            )}
          </div>
        </div>

        {projects.length >= 1000 && (
          <div className="mx-5 sm:mx-6 mt-3 px-3 py-2 text-xs bg-amber-50 border border-amber-300 text-amber-900 rounded-lg">
            Wyświetlono maksymalny limit 1000 projektów z bazy. Zarchiwizuj starsze zlecenia (&gt; 6 mies.), aby przyspieszyć ładowanie listy.
          </div>
        )}
        {errorMsg && (
          <div className="mx-5 sm:mx-6 mt-3 px-3 py-2 text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div className="mx-5 sm:mx-6 mt-3 px-3 py-2 text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg flex items-center justify-between">
            <span>{infoMsg}</span>
            <button type="button" onClick={() => setInfoMsg(null)} className="p-0.5">
              <X className="w-3.5 h-3.5" />
            </button>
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
              <div className="text-sm font-medium text-slate-700">
                {projects.length === 0 ? 'Brak zapisanych zleceń' : 'Brak zleceń dla wybranego filtra'}
              </div>
              <p className="text-xs text-slate-500">
                {projects.length === 0
                  ? 'Oblicz wycenę w kalkulatorze i kliknij „Zapisz zlecenie”, aby pojawiło się na tej liście.'
                  : 'Wyczyść wyszukiwarkę lub wybierz zakładkę „Wszystkie”.'}
              </p>
            </div>
          ) : (
            filtered.map((p) => {
              const createdMs = extractTimestampMillis(p.createdAt);
              const isOlderThan6Months = isProjectOlderThanSixMonths(p);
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
              const cartCountVal =
                Number(p.formData?.projectCount) ||
                (Array.isArray(p.formData?.cartProjects) ? p.formData.cartProjects.length : 1);
              const isCustom = p.formData?.tryb === 'niestandardowa';
              const isPillowcase = p.formData?.tryb === 'poszewka';
              const customTitle = String(p.formData?.customTitle ?? '').trim();
              const isShortening = p.formData?.tryb === 'skracanie';
              const shorteningSide = p.formData?.kierunekSkracania === 'gora' ? 'gora' : 'dol';
              const wfStatus = getProjectWorkflowStatus(p);
              const wfMeta = WORKFLOW_STATUS_META[wfStatus];
              const customerLabel = getProjectCustomerLabel(p);
              const pickupDateIso = getProjectPickupDate(p);

              return (
                <div
                  key={p.id}
                  className="px-5 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1 space-y-1">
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

                      {p.status === 'archived' ? (
                        <span className="text-[11px] font-medium text-slate-500 bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                          Zarchiwizowane
                        </span>
                      ) : isAdmin ? (
                        <select
                          value={wfStatus}
                          disabled={updatingStatusId === p.id}
                          onChange={(e) =>
                            void handleWorkflowChange(p, e.target.value as OrderWorkflowStatus)
                          }
                          aria-label={`Status realizacji zlecenia ${p.orderNumber}`}
                          className={`text-[11px] font-semibold px-1.5 py-0.5 rounded border focus:outline-none ${wfMeta.badgeClass}`}
                        >
                          <option value="nowe">Nowe</option>
                          <option value="w_szyciu">W szyciu</option>
                          <option value="gotowe">Gotowe</option>
                          <option value="odebrane">Odebrane</option>
                        </select>
                      ) : (
                        wfStatus !== 'nowe' && (
                          <span
                            className={`text-[11px] font-semibold px-1.5 py-0.5 rounded border ${wfMeta.badgeClass}`}
                          >
                            {wfMeta.label}
                          </span>
                        )
                      )}

                      {isOlderThan6Months && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded">
                          <Clock className="w-3 h-3" />
                          &gt; 6 mies.
                        </span>
                      )}
                    </div>

                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span>Data: {dateLabel}</span>
                      <span>· Pozycji: {p.lineItems.length}</span>
                      <span>
                        · Wartość:{' '}
                        <strong className="font-mono-num text-emerald-700">
                          {formatPln(p.totalAmount)}
                        </strong>
                      </span>
                      {customerLabel && (
                        <span className="text-slate-700 font-medium">· {customerLabel}</span>
                      )}
                      {pickupDateIso && (
                        <span className="inline-flex items-center gap-1 text-slate-600">
                          <Calendar className="w-3 h-3" />
                          Odbiór: {formatPickupDatePl(pickupDateIso)}
                        </span>
                      )}
                    </div>

                    {typeof p.formData?.uwagiKrawcowej === 'string' &&
                      p.formData.uwagiKrawcowej.trim() !== '' && (
                        <div className="text-[11px] text-amber-900 bg-amber-50/80 border border-amber-200/70 rounded px-2 py-0.5 truncate max-w-md">
                          Uwagi: {p.formData.uwagiKrawcowej.trim()}
                        </div>
                      )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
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
                      onClick={() => void handleShare(p)}
                      className="p-1.5 text-slate-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-lg"
                      title="Udostępnij lub skopiuj podsumowanie wyceny"
                    >
                      {sharedProjectId === p.id ? (
                        <Check className="w-4 h-4 text-emerald-700" />
                      ) : (
                        <Share2 className="w-4 h-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={exportingProjectId === p.id}
                      onClick={() => void handleExportPdf(p)}
                      className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-100 disabled:opacity-60 rounded-lg"
                      title="Pobierz PDF z rysunkiem technicznym"
                    >
                      {exportingProjectId === p.id ? (
                        <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                      ) : (
                        <FileDown className="w-4 h-4" />
                      )}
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
      {pendingPdfJob && (
        <SavedProjectSvgRenderer
          items={pendingPdfJob.items}
          onReady={(captured) => {
            void runPdfExportWithCaptured(pendingPdfJob.project, captured);
          }}
        />
      )}
    </div>
  );
}
