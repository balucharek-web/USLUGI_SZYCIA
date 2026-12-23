import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calculator,
  Check,
  CheckCircle2,
  FileDown,
  Loader2,
  LogIn,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Ruler,
  Save,
  ScanBarcode,
  Search,
  Share2,
  ShoppingCart,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  clampString,
  type CartProjectItem,
  type NumericFormInput,
  type QuoteLineItem,
  type SavedProjectRecord,
  type SelectedThreadItem,
  type StoreProduct,
  type StoreRecord,
} from '../types/domain';
import {
  calculatePillowcaseQuote,
  PILLOWCASE_SIZE_PRESETS,
  resolvePillowcaseService,
  type PillowcaseFabricLayout,
  type ZipperSide,
} from '../lib/pillowcaseQuote';
import { AdminNoteField } from './AdminNoteField';
import {
  formatLineItemQuantity,
  formatPln,
  odmianaSztuka,
  recalculateLineItem,
  roundCurrency,
} from '../lib/quoteEngine';
import { filterAndRankProducts, MIN_SEARCH_QUERY_LENGTH } from '../lib/productSearch';
import { extractBoltSizeCm } from '../lib/tailorChecks';
import { restoreSavedLineItem } from '../lib/savedProjectRestore';
import { buildSingleQuoteShareText, shareOrCopyQuoteText } from '../lib/quoteShare';
import {
  extractTimestampMillis,
  findStoreProjectsByOrderNumber,
  saveProjectToStore,
} from '../services/firestoreService';
import { PillowcaseSvgPreview } from './PillowcaseSvgPreview';
import { SaveProjectModal } from './SaveProjectModal';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import {
  PrintCostTable,
  PrintDocumentHeader,
  PrintFooterSignatures,
  PrintSpecAndNotes,
  PrintVisualFrame,
} from './UnifiedPrintParts';
import { findProductByBarcode, playScanBeep } from '../lib/barcodeLookup';
import { useUsbBarcodeScanner } from '../hooks/useUsbBarcodeScanner';

interface PillowcaseWorkspaceProps {
  store: StoreRecord;
  products: StoreProduct[];
  catalogLoading: boolean;
  uid: string | null;
  isAdmin: boolean;
  canSaveProjects: boolean;
  canManageProjects?: boolean;
  onBackToMenu: () => void;
  onRequestLogin: () => void;
  loadedProject: SavedProjectRecord | null;
  onClearLoadedProject: () => void;
  onAddToCart?: (item: CartProjectItem) => void;
  onOpenCart?: () => void;
}

interface PillowcaseUndoSnapshot {
  widthCm: NumericFormInput;
  heightCm: NumericFormInput;
  quantity: NumericFormInput;
  zipperSide: ZipperSide;
  selectedFabric: StoreProduct | null;
  selectedNici: SelectedThreadItem[];
  notes: string;
  quoteItems: QuoteLineItem[];
  quoteLayout: PillowcaseFabricLayout | null;
  hasCalculated: boolean;
  activeOrderNumber?: string;
}

export function PillowcaseWorkspace({
  store,
  products,
  catalogLoading,
  uid,
  isAdmin,
  canSaveProjects,
  canManageProjects = false,
  onBackToMenu,
  onRequestLogin,
  loadedProject,
  onClearLoadedProject,
  onAddToCart,
  onOpenCart,
}: PillowcaseWorkspaceProps) {
  const [selectedFabric, setSelectedFabric] = useState<StoreProduct | null>(null);
  const [fabricQuery, setFabricQuery] = useState('');
  const [fabricDropdownOpen, setFabricDropdownOpen] = useState(false);

  const [widthCm, setWidthCm] = useState<NumericFormInput>(40);
  const [heightCm, setHeightCm] = useState<NumericFormInput>(40);
  const [zipperSide, setZipperSide] = useState<ZipperSide>('dol');
  const [quantity, setQuantity] = useState<NumericFormInput>(1);
  const [notes, setNotes] = useState('');

  // Optional threads
  const [selectedNici, setSelectedNici] = useState<SelectedThreadItem[]>([]);
  const [showNiciPicker, setShowNiciPicker] = useState(false);
  const [niciQuery, setNiciQuery] = useState('');

  // Calculated quote state
  const [hasCalculated, setHasCalculated] = useState(false);
  const [quoteItems, setQuoteItems] = useState<QuoteLineItem[]>([]);
  const [calculatedItems, setCalculatedItems] = useState<QuoteLineItem[]>([]);
  const [calculatedSignature, setCalculatedSignature] = useState<string | null>(null);
  const [editedRowIds, setEditedRowIds] = useState<Record<string, boolean>>({});
  const [quoteLayout, setQuoteLayout] = useState<PillowcaseFabricLayout | null>(null);
  const [quoteWarnings, setQuoteWarnings] = useState<string[]>([]);
  const [calcError, setCalcError] = useState<string | null>(null);
  const [shareDone, setShareDone] = useState<'shared' | 'copied' | null>(null);

  // Save / Export / Cart / Scanner state
  const [activeOrderNumber, setActiveOrderNumber] = useState<string | undefined>(undefined);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [orderNumber, setOrderNumber] = useState('');
  const [customerLabel, setCustomerLabel] = useState('');
  const [pickupDate, setPickupDate] = useState('');
  const [savingProject, setSavingProject] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [duplicateMatches, setDuplicateMatches] = useState<{
    orderNumber: string;
    projects: SavedProjectRecord[];
    dateLabel: string;
  } | null>(null);
  const [saveFeedback, setSaveFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const [cartAddedBanner, setCartAddedBanner] = useState<string | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<PillowcaseUndoSnapshot | null>(null);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanNotice, setScanNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  const svgRef = useRef<SVGSVGElement | null>(null);
  const quoteSectionRef = useRef<HTMLDivElement | null>(null);
  const fabricDropdownRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!fabricDropdownOpen) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        fabricDropdownRef.current &&
        !fabricDropdownRef.current.contains(e.target as Node)
      ) {
        setFabricDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [fabricDropdownOpen]);

  const serviceInfo = useMemo(() => resolvePillowcaseService(products), [products]);

  const fabricProducts = useMemo(
    () => products.filter((p) => p.category === 'zaslony' || p.category === 'firany'),
    [products]
  );

  const niciProducts = useMemo(
    () => products.filter((p) => p.category === 'nici'),
    [products]
  );

  const filteredFabrics = useMemo(
    () =>
      filterAndRankProducts(fabricProducts, fabricQuery, {
        limit: 30,
        minQueryLength: MIN_SEARCH_QUERY_LENGTH,
      }),
    [fabricProducts, fabricQuery]
  );

  const filteredNici = useMemo(
    () =>
      filterAndRankProducts(niciProducts, niciQuery, {
        limit: 25,
        minQueryLength: MIN_SEARCH_QUERY_LENGTH,
      }),
    [niciProducts, niciQuery]
  );

  const numericWidth = typeof widthCm === 'number' && widthCm > 0 ? widthCm : 40;
  const numericHeight = typeof heightCm === 'number' && heightCm > 0 ? heightCm : 40;
  const numericQty = typeof quantity === 'number' && quantity >= 1 ? Math.round(quantity) : 1;

  const totalAmount = useMemo(
    () => roundCurrency(quoteItems.reduce((acc, item) => acc + item.suma, 0)),
    [quoteItems]
  );

  const hasManualOverrides = Object.keys(editedRowIds).length > 0;

  // Handle USB / camera barcode scanning directly into fabric or threads
  const handleBarcodeResult = (rawCode: string) => {
    const lookup = findProductByBarcode(products, rawCode);
    const match = lookup?.product;
    if (!match) {
      setScanNotice({
        kind: 'error',
        text: `Nie znaleziono produktu o kodzie „${rawCode}” w katalogu sklepu ${store.numer}.`,
      });
      return;
    }

    if (match.category === 'zaslony' || match.category === 'firany') {
      playScanBeep();
      setSelectedFabric(match);
      setFabricQuery('');
      setFabricDropdownOpen(false);
      setScanNotice({
        kind: 'success',
        text: `Wybrano tkaninę: ${match.opis || match.referencja} (${formatPln(match.cena)}/mb).`,
      });
      return;
    }

    if (match.category === 'nici') {
      playScanBeep();
      setSelectedNici((prev) => {
        const existingIdx = prev.findIndex((n) => n.referencja === match.referencja);
        if (existingIdx >= 0) {
          return prev.map((n, i) => (i === existingIdx ? { ...n, qty: n.qty + 1 } : n));
        }
        return [
          ...prev,
          {
            id: match.id,
            referencja: match.referencja,
            ean: match.ean,
            opis: match.opis || `Nici ${match.referencja}`,
            kolor: match.kolor,
            cena: match.cena,
            qty: 1,
          },
        ];
      });
      setScanNotice({
        kind: 'success',
        text: `Dodano nici: ${match.opis || match.referencja}.`,
      });
      return;
    }

    setScanNotice({
      kind: 'error',
      text: `Zeskanowany produkt (${match.opis || match.referencja}) nie jest tkaniną ani nićmi.`,
    });
  };

  useUsbBarcodeScanner({
    enabled: !scannerOpen && !saveModalOpen,
    onScan: handleBarcodeResult,
  });

  // Auto-hide scan notice after 4.5s
  useEffect(() => {
    if (!scanNotice) return;
    const t = window.setTimeout(() => setScanNotice(null), 4500);
    return () => window.clearTimeout(t);
  }, [scanNotice]);

  // Restore saved poszewka project from SavedProjectsModal
  useEffect(() => {
    if (!loadedProject || loadedProject.formData?.tryb !== 'poszewka') return;
    const fd = loadedProject.formData || {};

    const w = Number(fd.szerokosc);
    const h = Number(fd.wysokosc);
    const qty = Number(fd.iloscZamowienia);
    const side: ZipperSide = fd.stronaSuwaka === 'bok' ? 'bok' : 'dol';

    setWidthCm(Number.isFinite(w) && w >= 10 ? w : 40);
    setHeightCm(Number.isFinite(h) && h >= 10 ? h : 40);
    setQuantity(Number.isFinite(qty) && qty >= 1 ? Math.round(qty) : 1);
    setZipperSide(side);
    setNotes(typeof fd.uwagiKrawcowej === 'string' ? fd.uwagiKrawcowej : '');

    // Re-link fabric from catalog if present
    const savedFabricId = typeof fd.selectedFabricId === 'string' ? fd.selectedFabricId : '';
    const savedFabricRef = typeof fd.selectedFabricRef === 'string' ? fd.selectedFabricRef : '';
    const foundFabric =
      fabricProducts.find((p) => p.id === savedFabricId) ||
      fabricProducts.find((p) => savedFabricRef && p.referencja === savedFabricRef) ||
      null;
    setSelectedFabric(foundFabric);

    if (Array.isArray(fd.selectedNici)) {
      const restoredNici = (fd.selectedNici as Array<Record<string, unknown>>).map((n) => ({
        id: typeof n.id === 'string' ? n.id : undefined,
        referencja: String(n.referencja ?? ''),
        opis: String(n.opis ?? 'Nici'),
        kolor: typeof n.kolor === 'string' ? n.kolor : undefined,
        cena: Number(n.cena) || 0,
        qty: Math.max(1, Math.round(Number(n.qty) || 1)),
      }));
      setSelectedNici(restoredNici);
    } else {
      setSelectedNici([]);
    }

    const restoredItems = loadedProject.lineItems.map((li, idx) =>
      restoreSavedLineItem(li, idx, 'loaded_poszewka', true)
    );
    const calcPreview = calculatePillowcaseQuote({
      widthCm: Number.isFinite(w) && w >= 10 ? w : 40,
      heightCm: Number.isFinite(h) && h >= 10 ? h : 40,
      quantity: Number.isFinite(qty) && qty >= 1 ? Math.round(qty) : 1,
      zipperSide: side,
      fabric: foundFabric,
      selectedNici: [],
      products,
    });

    setQuoteItems(restoredItems);
    setQuoteLayout(calcPreview.layout);
    setQuoteWarnings(calcPreview.warnings);
    setEditedRowIds({});
    setHasCalculated(true);
    setActiveOrderNumber(loadedProject.orderNumber);
    setOrderNumber(loadedProject.orderNumber);
    setSaveFeedback({
      kind: 'success',
      text: `Wczytano zapisane zlecenie #${loadedProject.orderNumber}.`,
    });
    onClearLoadedProject();
  }, [loadedProject, fabricProducts, products, onClearLoadedProject]);

  const runCalculation = (overrideQty?: number) => {
    const wVal = typeof widthCm === 'number' ? widthCm : parseFloat(String(widthCm));
    const hVal = typeof heightCm === 'number' ? heightCm : parseFloat(String(heightCm));
    const qVal = overrideQty ?? (typeof quantity === 'number' ? quantity : parseInt(String(quantity), 10));

    if (!selectedFabric) {
      setCalcError('Wybierz tkaninę z katalogu sklepu.');
      return;
    }
    if (!Number.isFinite(wVal) || wVal < 10 || wVal > 300) {
      setCalcError('Podaj poprawną szerokość poszewki (od 10 do 300 cm).');
      return;
    }
    if (!Number.isFinite(hVal) || hVal < 10 || hVal > 300) {
      setCalcError('Podaj poprawną wysokość poszewki (od 10 do 300 cm).');
      return;
    }
    if (!Number.isFinite(qVal) || qVal < 1 || qVal > 500) {
      setCalcError('Podaj poprawną ilość sztuk (od 1 do 500).');
      return;
    }
    if (selectedNici.length === 0) {
      setCalcError('Dodaj wymagane nici do zlecenia.');
      setShowNiciPicker(true);
      return;
    }

    setCalcError(null);
    setSaveFeedback(null);
    setCartAddedBanner(null);

    const out = calculatePillowcaseQuote({
      widthCm: wVal,
      heightCm: hVal,
      quantity: qVal,
      zipperSide,
      fabric: selectedFabric,
      selectedNici,
      products,
    });

    setQuoteItems(out.items);
    setCalculatedItems(out.items);
    setCalculatedSignature(
      JSON.stringify({
        w: wVal,
        h: hVal,
        q: qVal,
        z: zipperSide,
        f: selectedFabric.id,
        n: selectedNici.map((x) => `${x.referencja}:${x.qty}`),
      })
    );
    setQuoteLayout(out.layout);
    setQuoteWarnings(out.warnings);
    setEditedRowIds({});
    setHasCalculated(true);

    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.setTimeout(() => {
        quoteSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  const handleQtyDelta = (delta: number) => {
    const nextQty = Math.max(1, Math.min(500, numericQty + delta));
    setQuantity(nextQty);
    if (hasCalculated) {
      runCalculation(nextQty);
    }
  };

  const handleLineItemEdit = (rowId: string, field: 'cena' | 'ilosc', rawValue: string) => {
    const parsed = parseFloat(rawValue.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) return;

    setQuoteItems((prev) =>
      prev.map((item) => {
        if (item.id !== rowId) return item;
        const nextPrice = field === 'cena' ? parsed : item.cenaJednostkowa;
        const nextQty = field === 'ilosc' ? parsed : item.ilosc;
        return recalculateLineItem(item, nextPrice, nextQty);
      })
    );
    setEditedRowIds((prev) => ({ ...prev, [rowId]: true }));
  };

  const handleAddNici = (prod: StoreProduct) => {
    setSelectedNici((prev) => {
      const idx = prev.findIndex((n) => n.referencja === prod.referencja);
      if (idx >= 0) {
        return prev.map((n, i) => (i === idx ? { ...n, qty: n.qty + 1 } : n));
      }
      return [
        ...prev,
        {
          id: prod.id,
          referencja: prod.referencja,
          ean: prod.ean,
          opis: prod.opis || `Nici ${prod.referencja}`,
          kolor: prod.kolor,
          cena: prod.cena,
          qty: 1,
        },
      ];
    });
    setNiciQuery('');
    setShowNiciPicker(false);
  };

  const handleReset = () => {
    if (hasCalculated || selectedFabric || notes.trim() || selectedNici.length > 0) {
      setUndoSnapshot({
        widthCm,
        heightCm,
        quantity,
        zipperSide,
        selectedFabric,
        selectedNici,
        notes,
        quoteItems,
        quoteLayout,
        hasCalculated,
        activeOrderNumber,
      });
    }
    setSelectedFabric(null);
    setFabricQuery('');
    setWidthCm(40);
    setHeightCm(40);
    setZipperSide('dol');
    setQuantity(1);
    setNotes('');
    setSelectedNici([]);
    setShowNiciPicker(false);
    setHasCalculated(false);
    setQuoteItems([]);
    setCalculatedItems([]);
    setCalculatedSignature(null);
    setEditedRowIds({});
    setQuoteLayout(null);
    setQuoteWarnings([]);
    setCalcError(null);
    setActiveOrderNumber(undefined);
    setOrderNumber('');
    setSaveFeedback(null);
    setCartAddedBanner(null);
  };

  const handleUndoReset = () => {
    if (!undoSnapshot) return;
    setWidthCm(undoSnapshot.widthCm);
    setHeightCm(undoSnapshot.heightCm);
    setQuantity(undoSnapshot.quantity);
    setZipperSide(undoSnapshot.zipperSide);
    setSelectedFabric(undoSnapshot.selectedFabric);
    setFabricQuery(
      undoSnapshot.selectedFabric
        ? `${undoSnapshot.selectedFabric.referencja} — ${undoSnapshot.selectedFabric.opis || ''}`
        : ''
    );
    setSelectedNici(undoSnapshot.selectedNici);
    setNotes(undoSnapshot.notes);
    setQuoteItems(undoSnapshot.quoteItems);
    setCalculatedItems(undoSnapshot.quoteItems);
    setCalculatedSignature(
      undoSnapshot.hasCalculated
        ? JSON.stringify({
            w: typeof undoSnapshot.widthCm === 'number' ? undoSnapshot.widthCm : parseFloat(String(undoSnapshot.widthCm)),
            h: typeof undoSnapshot.heightCm === 'number' ? undoSnapshot.heightCm : parseFloat(String(undoSnapshot.heightCm)),
            q: typeof undoSnapshot.quantity === 'number' ? undoSnapshot.quantity : parseInt(String(undoSnapshot.quantity), 10),
            z: undoSnapshot.zipperSide,
            f: undoSnapshot.selectedFabric?.id ?? '',
            n: undoSnapshot.selectedNici.map((x) => `${x.referencja}:${x.qty}`),
          })
        : null
    );
    setQuoteLayout(undoSnapshot.quoteLayout);
    setHasCalculated(undoSnapshot.hasCalculated);
    setActiveOrderNumber(undoSnapshot.activeOrderNumber);
    setUndoSnapshot(null);
  };

  const dimensionsSummary = useMemo(() => {
    const parts = [
      `Rozmiar gotowy: ${Math.round(numericWidth)} × ${Math.round(numericHeight)} cm`,
      `Suwak: ${zipperSide === 'bok' ? 'z boku' : 'na dole'}`,
      `Ilość: ${numericQty} ${odmianaSztuka(numericQty)}`,
    ];
    if (selectedFabric) {
      const bolt = extractBoltSizeCm(selectedFabric);
      parts.push(
        `Tkanina: ${selectedFabric.referencja}${bolt ? ` (belka ${bolt} cm)` : ''}`
      );
    }
    return parts.join(' · ');
  }, [numericWidth, numericHeight, zipperSide, numericQty, selectedFabric]);

  const handleAddCurrentToCart = async () => {
    if (!onAddToCart || !hasCalculated || quoteItems.length === 0) return;

    let previewDataUrl: string | null = null;
    let previewAspectRatio: number | undefined;
    try {
      const { captureSvgSnapshot } = await import('../lib/pdfExport');
      const snap = await captureSvgSnapshot(svgRef.current);
      if (snap) {
        previewDataUrl = snap.dataUrl;
        previewAspectRatio = snap.aspectRatio;
      }
    } catch {
      // Optional visual snapshot
    }

    const label = `Poszewka na suwak (${Math.round(numericWidth)}×${Math.round(numericHeight)} cm)`;
    const editDraft: Record<string, unknown> = {
      tryb: 'poszewka',
      szerokosc: Math.round(numericWidth),
      wysokosc: Math.round(numericHeight),
      stronaSuwaka: zipperSide,
      iloscZamowienia: numericQty,
      uwagiKrawcowej: clampString(notes, BLUEPRINT_LIMITS.UWAGI_MAX),
      selectedFabricId: selectedFabric?.id || '',
      selectedFabricRef: selectedFabric?.referencja || '',
      selectedFabricOpis: clampString(selectedFabric?.opis || '', 160),
      selectedFabricRozmiar: selectedFabric?.rozmiar || '',
      selectedFabricCena: selectedFabric?.cena ?? 0,
      selectedNici: selectedNici.map((n) => ({
        id: n.id || '',
        referencja: n.referencja,
        opis: n.opis,
        kolor: n.kolor || '',
        cena: n.cena,
        qty: n.qty,
      })),
    };
    onAddToCart({
      id: `cart_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      kind: 'poszewka',
      type: 'Zasłony',
      style: 'Żabki',
      dimensionsSummary,
      quantity: numericQty,
      seamstressNotes: notes.trim() || undefined,
      lineItems: quoteItems.map((i) => ({ ...i })),
      totalAmount,
      previewImageDataUrl: previewDataUrl,
      previewAspectRatio,
      editDraft,
      addedAt: Date.now(),
    });
    setCartAddedBanner(`Dodano „${label}” do koszyka klienta.`);
  };

  const handleExportPdf = async () => {
    if (!hasCalculated || quoteItems.length === 0 || exportingPdf) return;
    setExportingPdf(true);
    try {
      const { exportQuoteToPdf } = await import('../lib/pdfExport');
      await exportQuoteToPdf({
        storeName: store.nazwa,
        storeNumer: store.numer,
        orderNumber: activeOrderNumber,
        type: 'Zasłony',
        style: 'Żabki',
        customHeaderBadge: 'USŁUGA SZYCIA — POSZEWKA NA SUWAK',
        customConfigTitle: `Konfiguracja: Poszewka na suwak · ${Math.round(numericWidth)} × ${Math.round(numericHeight)} cm`,
        customFilePrefix: `poszewka_${Math.round(numericWidth)}x${Math.round(numericHeight)}`,
        dimensionsSummary,
        seamstressNotes: notes.trim() || undefined,
        items: quoteItems,
        totalAmount,
        svgElement: svgRef.current,
      });
    } catch (err) {
      setSaveFeedback({
        kind: 'error',
        text:
          err instanceof Error && err.message
            ? `Nie udało się wygenerować PDF: ${err.message}`
            : 'Nie udało się wygenerować pliku PDF. Spróbuj ponownie.',
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hasCalculated || quoteItems.length === 0) return;

    const cleanNum = orderNumber.trim();
    if (!BLUEPRINT_LIMITS.ORDER_NUMBER_REGEX.test(cleanNum)) {
      setSaveFeedback({
        kind: 'error',
        text: 'Numer zlecenia musi składać się z dokładnie 6 cyfr (np. 482910).',
      });
      return;
    }

    const canModifyExisting = Boolean(canManageProjects && uid);
    if (!canSaveProjects || !uid) {
      setSaveModalOpen(false);
      onRequestLogin();
      return;
    }
    const effectiveUid = uid;

    setSavingProject(true);
    setSaveFeedback(null);
    try {
      const isConfirmedDuplicate =
        duplicateMatches !== null && duplicateMatches.orderNumber === cleanNum;

      if (!isConfirmedDuplicate) {
        const existing = await findStoreProjectsByOrderNumber(store.id, cleanNum);
        if (existing.length > 0) {
          const ms = extractTimestampMillis(existing[0].createdAt);
          setDuplicateMatches({
            orderNumber: cleanNum,
            projects: existing,
            dateLabel: ms ? new Date(ms).toLocaleDateString('pl-PL') : 'dziś',
          });
          setSavingProject(false);
          return;
        }
      }

      const formData: Record<string, unknown> = {
        tryb: 'poszewka',
        szerokosc: Math.round(numericWidth),
        wysokosc: Math.round(numericHeight),
        stronaSuwaka: zipperSide,
        iloscZamowienia: numericQty,
        uwagiKrawcowej: clampString(notes, BLUEPRINT_LIMITS.UWAGI_MAX),
        selectedFabricId: selectedFabric?.id || '',
        selectedFabricRef: selectedFabric?.referencja || '',
        selectedFabricOpis: clampString(selectedFabric?.opis || '', 160),
        selectedFabricRozmiar: selectedFabric?.rozmiar || '',
        selectedFabricCena: selectedFabric?.cena ?? 0,
        selectedNici: selectedNici.map((n) => ({
          id: n.id || '',
          referencja: n.referencja,
          opis: n.opis,
          kolor: n.kolor || '',
          cena: n.cena,
          qty: n.qty,
        })),
        workflowStatus: 'nowe',
        ...(customerLabel.trim() ? { opisKlienta: clampString(customerLabel, 60) } : {}),
        ...(/^\d{4}-\d{2}-\d{2}$/.test(pickupDate.trim()) ? { pickupDate: pickupDate.trim() } : {}),
      };

      await saveProjectToStore({
        storeId: store.id,
        orderNumber: cleanNum,
        type: 'Zasłony',
        style: 'Żabki',
        storeName: `${store.numer} ${store.nazwa}`,
        formData,
        lineItems: quoteItems.map((item) => ({
          referencja: item.referencja || '—',
          opis: item.opis,
          cena: item.cenaJednostkowa,
          ilosc: formatLineItemQuantity(item),
          suma: item.suma,
        })),
        totalAmount,
        uid: effectiveUid,
        isAdmin,
        canModifyExisting,
        replaceExistingProjects:
          isConfirmedDuplicate && duplicateMatches && canModifyExisting
            ? duplicateMatches.projects
            : [],
      });

      const replacedOld = Boolean(isConfirmedDuplicate && duplicateMatches && canModifyExisting);
      setActiveOrderNumber(cleanNum);
      setDuplicateMatches(null);
      setSaveModalOpen(false);
      setSaveFeedback({
        kind: 'success',
        text: replacedOld
          ? `Zastąpiono zapisane zlecenie #${cleanNum} w bazie sklepu ${store.numer}.`
          : `Zapisano zlecenie #${cleanNum} w bazie sklepu ${store.numer}.`,
      });
    } catch (err) {
      const raw = err instanceof Error ? err.message : '';
      const isPermErr = raw.includes('permission') || raw.includes('PERMISSION_DENIED');
      setSaveFeedback({
        kind: 'error',
        text: isPermErr
          ? 'Brak uprawnień do zapisu w tym sklepie.'
          : raw || 'Nie udało się zapisać projektu.',
      });
      setSaveModalOpen(false);
    } finally {
      setSavingProject(false);
    }
  };

  const selectedBoltCm = extractBoltSizeCm(selectedFabric);

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0 print:block print:h-auto">
      {/* Compact single-row header bar — matches CalculatorWorkspace */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToMenu}
            className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            title="Wróć do menu wyboru usług"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Menu</span>
          </button>
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight whitespace-nowrap">
              Poszewka na suwak
            </h1>
            {activeOrderNumber && (
              <span className="font-mono-num text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">
                #{activeOrderNumber}
              </span>
            )}
            <span className="hidden sm:inline text-xs text-slate-500 truncate">
              Sklep {store.numer} {store.nazwa} · Dobierz tkaninę, rozmiar poszewki i stronę suwaka
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
          <span>Wyczyść</span>
        </button>
      </div>

      {/* Undo Reset Floating Bottom Toast */}
      {undoSnapshot && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1.5rem)] max-w-md px-3.5 py-2.5 bg-slate-900 text-white rounded-xl border border-slate-700 flex items-center justify-between gap-3 text-xs shadow-xl"
        >
          <span>Wyczyszczono formularz poszewki.</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleUndoReset}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-white hover:bg-slate-100 text-slate-900 font-semibold rounded-lg transition-colors whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Cofnij</span>
            </button>
            <button
              type="button"
              onClick={() => setUndoSnapshot(null)}
              className="p-1 text-slate-400 hover:text-white"
              aria-label="Zamknij"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Barcode Scan Toast */}
      {scanNotice && (
        <div
          role={scanNotice.kind === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`no-print px-3.5 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 shrink-0 ${
            scanNotice.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <ScanBarcode className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate font-medium">{scanNotice.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setScanNotice(null)}
            className="p-0.5 shrink-0"
            aria-label="Zamknij komunikat"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Save Feedback */}
      {saveFeedback && (
        <div
          className={`no-print px-3.5 py-2 rounded-lg border text-xs flex items-center justify-between gap-2 shrink-0 ${
            saveFeedback.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{saveFeedback.text}</span>
          </div>
          <button type="button" onClick={() => setSaveFeedback(null)} className="p-1 hover:opacity-70 shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main full-width 3-column desktop layout — matches CalculatorWorkspace 1:1 */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(300px,1.02fr)_minmax(360px,1.22fr)_minmax(270px,1fr)] gap-3 lg:flex-1 lg:min-h-0 items-stretch print:hidden">
        {/* Column 1: Configuration Form (pinned footer, internal scroll on desktop) */}
        <section className="no-print bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col overflow-hidden lg:h-full lg:min-h-0">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runCalculation();
            }}
            noValidate
            autoComplete="off"
            className="flex flex-col lg:h-full lg:min-h-0"
          >
            <div className="p-3.5 lg:p-3 space-y-3 lg:space-y-2.5 lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
              {/* 1. Fabric Selection */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700">
                    Tkanina z katalogu sklepu
                  </label>
                  <span className="text-[11px] text-slate-400 font-mono-num">
                    {catalogLoading ? 'Ładowanie...' : `${fabricProducts.length} tkanin`}
                  </span>
                </div>

                {selectedFabric ? (
                  <div className="p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-lg flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 leading-snug break-words">
                        {selectedFabric.opis || selectedFabric.referencja}
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="font-mono-num">Ref. {selectedFabric.referencja}</span>
                        <span>·</span>
                        <strong className="font-mono-num text-emerald-800">
                          {formatPln(selectedFabric.cena)}/mb
                        </strong>
                        {selectedBoltCm && (
                          <>
                            <span>·</span>
                            <span>belka {selectedBoltCm} cm</span>
                          </>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedFabric(null);
                        setFabricQuery('');
                      }}
                      className="p-1 text-slate-400 hover:text-rose-600 rounded-md shrink-0"
                      title="Usuń wybraną tkaninę"
                      aria-label="Usuń wybraną tkaninę"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <div ref={fabricDropdownRef} className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-autocomplete="list"
                      data-form-type="other"
                      value={fabricQuery}
                      onFocus={() => {
                        if (fabricQuery.trim().length >= MIN_SEARCH_QUERY_LENGTH) {
                          setFabricDropdownOpen(true);
                        }
                      }}
                      onChange={(e) => {
                        const val = e.target.value;
                        setFabricQuery(val);
                        setFabricDropdownOpen(val.trim().length >= MIN_SEARCH_QUERY_LENGTH);
                      }}
                      placeholder="Wpisz min. 3 znaki (ref., EAN lub nazwa)..."
                      className="w-full pl-9 pr-10 py-2 text-xs sm:text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/15"
                    />
                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors"
                      title="Skanuj kod kreskowy EAN aparatem"
                      aria-label="Skanuj kod EAN"
                    >
                      <ScanBarcode className="w-4 h-4" />
                    </button>

                    {fabricDropdownOpen && fabricQuery.trim().length >= MIN_SEARCH_QUERY_LENGTH && (
                      <div className="absolute left-0 right-0 top-full mt-1 z-20 bg-white border border-slate-200 rounded-xl shadow-lg max-h-56 overflow-y-auto divide-y divide-slate-100">
                        {filteredFabrics.length === 0 ? (
                          <div className="px-3.5 py-3 text-xs text-slate-500">
                            Brak pasujących tkanin w katalogu.
                          </div>
                        ) : (
                          filteredFabrics.map((item) => {
                            const bolt = extractBoltSizeCm(item);
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onClick={() => {
                                  setSelectedFabric(item);
                                  setFabricQuery('');
                                  setFabricDropdownOpen(false);
                                }}
                                className="w-full px-3 py-2 text-left hover:bg-emerald-50/70 transition-colors flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-slate-900 truncate">
                                    {item.opis || item.referencja}
                                  </div>
                                  <div className="text-[11px] text-slate-500 font-mono-num">
                                    Ref. {item.referencja}
                                    {bolt ? ` · ${bolt} cm` : ''}
                                    {item.category === 'firany' ? ' · Firana' : ' · Zasłona'}
                                  </div>
                                </div>
                                <span className="text-xs font-mono-num font-bold text-emerald-700 whitespace-nowrap shrink-0">
                                  {formatPln(item.cena)}
                                </span>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 2. Quick Size Presets + Custom Dimensions */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Rozmiar poszewki (gotowy)
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {PILLOWCASE_SIZE_PRESETS.map((preset) => {
                    const isSelected =
                      Number(widthCm) === preset.widthCm && Number(heightCm) === preset.heightCm;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setWidthCm(preset.widthCm);
                          setHeightCm(preset.heightCm);
                        }}
                        className={`min-h-[34px] px-2 py-1 text-xs font-semibold rounded-lg border transition-colors font-mono-num ${
                          isSelected
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <div>
                    <label
                      htmlFor="pillow-width"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Szerokość (cm)
                    </label>
                    <input
                      id="pillow-width"
                      type="number"
                      min={10}
                      max={300}
                      step={1}
                      value={widthCm}
                      onChange={(e) =>
                        setWidthCm(e.target.value === '' ? '' : Number(e.target.value))
                      }
                      placeholder="np. 40"
                      className="w-full px-2.5 py-1.5 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pillow-height"
                      className="block text-[11px] font-medium text-slate-600 mb-1"
                    >
                      Wysokość (cm)
                    </label>
                    <input
                      id="pillow-height"
                      type="number"
                      min={10}
                      max={300}
                      step={1}
                      value={heightCm}
                      onChange={(e) =>
                        setHeightCm(e.target.value === '' ? '' : Number(e.target.value))
                      }
                      placeholder="np. 40"
                      className="w-full px-2.5 py-1.5 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                </div>
                <p className="text-[11px] text-slate-500 leading-snug">
                  Usługa: <strong className="text-slate-700">{serviceInfo.nazwa}</strong>{' '}
                  <span className="font-mono-num">
                    (Ref. {serviceInfo.referencja} · {formatPln(serviceInfo.cena)}/szt.)
                  </span>
                  . Zapas na szwy (+2 cm/str.) wliczony.
                </p>
              </div>

              {/* 3. Zipper Placement */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700 block">
                  Umiejscowienie suwaka
                </label>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setZipperSide('dol')}
                    className={`min-h-[36px] px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      zipperSide === 'dol'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Na dole ({Math.round(numericWidth)} cm)
                  </button>
                  <button
                    type="button"
                    onClick={() => setZipperSide('bok')}
                    className={`min-h-[36px] px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                      zipperSide === 'bok'
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    Z boku ({Math.round(numericHeight)} cm)
                  </button>
                </div>
              </div>

              {/* 4. Required Threads */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Nici</span>
                  <button
                    type="button"
                    onClick={() => setShowNiciPicker((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-900"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{showNiciPicker ? 'Ukryj' : 'Dodaj nici'}</span>
                  </button>
                </div>

                {showNiciPicker && (
                  <div className="p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                    <input
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-autocomplete="list"
                      data-form-type="other"
                      value={niciQuery}
                      onChange={(e) => setNiciQuery(e.target.value)}
                      placeholder="Wpisz min. 3 znaki (kolor lub ref.)..."
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md focus:outline-none focus:border-emerald-600"
                    />
                    <div className="max-h-32 overflow-y-auto divide-y divide-slate-200/70 bg-white rounded-md border border-slate-200">
                      {niciQuery.trim().length < MIN_SEARCH_QUERY_LENGTH ? (
                        <div className="px-3 py-2 text-xs text-slate-500">
                          Wpisz co najmniej 3 znaki, aby wyszukać nici.
                        </div>
                      ) : filteredNici.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-slate-500">Brak nici w katalogu.</div>
                      ) : (
                        filteredNici.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleAddNici(n)}
                            className="w-full px-2.5 py-1.5 text-left hover:bg-emerald-50 flex items-center justify-between gap-2 text-xs"
                          >
                            <span className="truncate text-slate-800">
                              {n.opis || n.kolor || n.referencja}
                            </span>
                            <span className="font-mono-num font-semibold text-emerald-700 shrink-0">
                              {formatPln(n.cena)}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {selectedNici.length > 0 && (
                  <div className="space-y-1">
                    {selectedNici.map((n, idx) => (
                      <div
                        key={`${n.referencja}_${idx}`}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-slate-800 truncate">{n.opis}</div>
                          <div className="text-[11px] text-slate-500 font-mono-num">
                            Ref. {n.referencja} · {formatPln(n.cena)}/szt.
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedNici((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, qty: Math.max(1, item.qty - 1) } : item
                                )
                              )
                            }
                            className="w-7 h-7 flex items-center justify-center bg-white border border-slate-200 rounded"
                            aria-label={`Zmniejsz ilość nici ${n.referencja}`}
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center font-mono-num font-semibold">{n.qty}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedNici((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, qty: item.qty + 1 } : item
                                )
                              )
                            }
                            className="w-7 h-7 flex items-center justify-center bg-white border border-slate-200 rounded"
                            aria-label={`Zwiększ ilość nici ${n.referencja}`}
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedNici((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1.5 text-slate-400 hover:text-rose-600"
                            aria-label={`Usuń nici ${n.referencja}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* 5. Quantity */}
              <div className="flex items-center justify-between gap-3">
                <label htmlFor="pillow-qty" className="text-xs font-semibold text-slate-700">
                  Ilość sztuk
                </label>
                <div className="inline-flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
                  <button
                    type="button"
                    onClick={() => handleQtyDelta(-1)}
                    className="w-8 h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 transition-colors"
                    aria-label="Zmniejsz ilość"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    id="pillow-qty"
                    type="number"
                    min={1}
                    max={500}
                    value={quantity}
                    onChange={(e) =>
                      setQuantity(e.target.value === '' ? '' : Math.max(1, Number(e.target.value)))
                    }
                    className="w-11 text-center text-sm font-mono-num font-bold text-slate-900 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    onClick={() => handleQtyDelta(1)}
                    className="w-8 h-8 flex items-center justify-center text-slate-600 hover:bg-slate-100 transition-colors"
                    aria-label="Zwiększ ilość"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* 6. Restored seamstress order notes */}
              <div className="space-y-1">
                <label
                  htmlFor="pillow-uwagi-krawcowej"
                  className="block text-[11px] font-semibold text-slate-700"
                >
                  Uwagi dla krawcowej (na wydruk zlecenia)
                </label>
                <textarea
                  id="pillow-uwagi-krawcowej"
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.UWAGI_MAX}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value.slice(0, BLUEPRINT_LIMITS.UWAGI_MAX))}
                  placeholder="np. ukryty suwak, dopasować wzór na froncie..."
                  className="w-full px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-lg bg-white resize-none h-[52px] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              {/* 7. Persistent diagnostic admin note (auto-expanded when saved note exists) */}
              <AdminNoteField
                id="pillow-notes-admin"
                storeId={store.id}
                noteKey="pillowcase"
                scopeLabel="Poszewka na suwak"
                uid={uid}
                canClear={Boolean(isAdmin)}
                defaultCollapsedWhenEmpty
                textareaClassName="h-[52px]"
              />
            </div>

            {/* Pinned Calculate CTA Footer — always visible at bottom of Column 1 */}
            <div className="p-3 lg:p-2.5 border-t border-slate-100 bg-slate-50/70 shrink-0 space-y-1.5">
              {calcError && (
                <div className="px-2.5 py-1.5 text-xs bg-rose-50 border border-rose-200 text-rose-800 rounded-lg">
                  {calcError}
                </div>
              )}
              <button
                type="submit"
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs transition-colors"
              >
                <Calculator className="w-4 h-4" />
                <span>{hasCalculated ? 'Przelicz wycenę' : 'Oblicz wycenę'}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Column 2: Cost Breakdown Table — matches CalculatorWorkspace 1:1 */}
        <section
          ref={quoteSectionRef}
          className={`${!hasCalculated ? 'hidden lg:flex' : 'flex'} flex-col gap-2.5 lg:h-full lg:min-h-0 scroll-mt-14`}
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col overflow-hidden lg:flex-1 lg:min-h-0">
            {/* Quote Card Header */}
            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-slate-900 truncate">
                  Kosztorys {activeOrderNumber ? `· Zlecenie #${activeOrderNumber}` : ''}
                </h2>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500">
                  <span>
                    {hasCalculated
                      ? 'Kliknij podkreśloną cenę lub ilość, aby skorygować'
                      : 'Wybierz tkaninę i rozmiar w formularzu'}
                  </span>
                  {Object.keys(editedRowIds).length > 0 && calculatedItems.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => {
                          setQuoteItems(calculatedItems);
                          setEditedRowIds({});
                        }}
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
                  {onAddToCart && (
                    <button
                      type="button"
                      onClick={() => void handleAddCurrentToCart()}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      <span>Do koszyka</span>
                    </button>
                  )}
                  {canSaveProjects ? (
                    <button
                      type="button"
                      onClick={() => {
                        setDuplicateMatches(null);
                        setOrderNumber(activeOrderNumber || '');
                        setSaveModalOpen(true);
                      }}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Zapisz</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onRequestLogin}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap"
                      title="Zaloguj się na konto sklepu, aby zapisać zlecenie w bazie"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>Zaloguj, aby zapisać</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => void handleExportPdf()}
                    className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors disabled:opacity-60 whitespace-nowrap"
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
                    onClick={() => {
                      const text = buildSingleQuoteShareText({
                        storeNumer: store.numer,
                        storeName: store.nazwa,
                        orderNumber: activeOrderNumber,
                        serviceLabel: 'Poszewka na suwak',
                        dimensionsSummary: `${numericWidth}×${numericHeight} cm · ${numericQty} ${odmianaSztuka(numericQty)} · zamek: ${zipperSide === 'bok' ? 'bok' : 'dół'}`,
                        items: quoteItems.map((li) => ({
                          opis: li.opis,
                          iloscLabel: formatLineItemQuantity(li),
                          suma: li.suma,
                        })),
                        totalAmount,
                        pickupDate: pickupDate || undefined,
                        notes,
                      });
                      void shareOrCopyQuoteText(text).then(
                        (res) => {
                          setShareDone(res);
                          window.setTimeout(() => setShareDone(null), 2200);
                        },
                        () => {
                          // User canceled share
                        }
                      );
                    }}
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
                    onClick={() => {
                      document.body.classList.remove('printing-cart');
                      window.print();
                    }}
                    className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>A4</span>
                  </button>
                </div>
              )}
            </div>

            {/* Cart Added Banner */}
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
                    onClick={() => setCartAddedBanner(null)}
                    className="p-1 text-emerald-700/70 hover:text-emerald-900 shrink-0"
                    aria-label="Zamknij komunikat"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}

            {/* Stale Quote Warning Banner */}
            {hasCalculated &&
              calculatedSignature !== null &&
              calculatedSignature !==
                JSON.stringify({
                  w: typeof widthCm === 'number' ? widthCm : parseFloat(String(widthCm)),
                  h: typeof heightCm === 'number' ? heightCm : parseFloat(String(heightCm)),
                  q: typeof quantity === 'number' ? quantity : parseInt(String(quantity), 10),
                  z: zipperSide,
                  f: selectedFabric?.id ?? '',
                  n: selectedNici.map((x) => `${x.referencja}:${x.qty}`),
                }) && (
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
                    onClick={() => runCalculation()}
                    className="min-h-[32px] px-2.5 py-1 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md whitespace-nowrap shrink-0 transition-colors"
                  >
                    Przelicz
                  </button>
                </div>
              )}

            {/* Warnings */}
            {quoteWarnings.length > 0 && (
              <div className="px-3.5 py-2 bg-amber-50 border-b border-amber-200 space-y-1 text-xs text-amber-950 shrink-0">
                {quoteWarnings.map((w, idx) => (
                  <div key={idx} className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {!hasCalculated ? (
              <div className="flex-1 min-h-[200px] flex flex-col items-center justify-center p-6 text-center space-y-2.5">
                <Sparkles className="w-8 h-8 text-emerald-600/70" />
                <div className="text-sm font-semibold text-slate-800">
                  Rozpocznij nowy projekt
                </div>
                <p className="text-xs sm:text-sm text-slate-500 max-w-xs">
                  Wybierz tkaninę, rozmiar poszewki i kliknij „Oblicz wycenę”, aby wyświetlić kosztorys oraz wizualizację.
                </p>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-auto min-h-0">
                  {/* Mobile stacked item list (< 640px) */}
                  <div className="sm:hidden divide-y divide-slate-100">
                    {quoteItems.map((item) => {
                      const isEdited = Boolean(editedRowIds[item.id]);
                      const isMissingFabric =
                        item.rowType === 'tkanina' && item.referencja === '—' && item.cenaJednostkowa === 0;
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

                          <div className="flex items-center gap-1.5 text-xs text-slate-600">
                            <input
                              type="number"
                              inputMode="decimal"
                              step="0.01"
                              min={0}
                              aria-label={`Cena: ${item.opis}`}
                              value={item.cenaJednostkowa}
                              onChange={(e) => handleLineItemEdit(item.id, 'cena', e.target.value)}
                              className={`w-20 min-h-[36px] text-right font-mono-num text-[13px] px-1.5 py-1 rounded transition-colors ${
                                isEdited
                                  ? 'bg-amber-100 border border-amber-400 text-slate-900 font-semibold'
                                  : 'bg-slate-50/80 border-b border-dashed border-slate-400 text-slate-900 focus:bg-white focus:border-emerald-600 focus:border-solid'
                              }`}
                            />
                            <span className="text-slate-400">zł ×</span>
                            <input
                              type="number"
                              inputMode="decimal"
                              step={item.jednostka === 'mb' ? '0.1' : '1'}
                              min={0}
                              aria-label={`Ilość: ${item.opis}`}
                              value={item.ilosc}
                              onChange={(e) => handleLineItemEdit(item.id, 'ilosc', e.target.value)}
                              className={`w-16 min-h-[36px] text-right font-mono-num text-[13px] px-1.5 py-1 rounded transition-colors ${
                                isEdited
                                  ? 'bg-amber-100 border border-amber-400 text-slate-900 font-semibold'
                                  : 'bg-slate-50/80 border-b border-dashed border-slate-400 text-slate-900 focus:bg-white focus:border-emerald-600 focus:border-solid'
                              }`}
                            />
                            <span className="text-slate-500">{item.jednostka}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop / tablet structured 5-column table (>= 640px) — matches CalculatorWorkspace */}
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
                        const isEdited = Boolean(editedRowIds[item.id]);
                        const isMissingFabric =
                          item.rowType === 'tkanina' && item.referencja === '—' && item.cenaJednostkowa === 0;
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
                                onChange={(e) => handleLineItemEdit(item.id, 'cena', e.target.value)}
                                className={`w-[74px] text-right font-mono-num text-[13px] px-1.5 py-1 rounded transition-colors ${
                                  isEdited
                                    ? 'bg-amber-100 border border-amber-400 text-slate-900 font-semibold'
                                    : 'bg-transparent border border-transparent border-b-slate-300 border-b-dashed hover:border-slate-300 hover:border-solid focus:bg-white focus:border-emerald-600 focus:border-solid'
                                }`}
                              />
                            </td>
                            <td className="py-1.5 px-2 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1 justify-end">
                                <input
                                  type="number"
                                  inputMode="decimal"
                                  step={item.jednostka === 'mb' ? '0.1' : '1'}
                                  min={0}
                                  aria-label={`Ilość: ${item.opis}`}
                                  value={item.ilosc}
                                  onChange={(e) => handleLineItemEdit(item.id, 'ilosc', e.target.value)}
                                  className={`w-16 text-right font-mono-num text-[13px] px-1.5 py-1 rounded transition-colors ${
                                    isEdited
                                      ? 'bg-amber-100 border border-amber-400 text-slate-900 font-semibold'
                                      : 'bg-transparent border border-transparent border-b-slate-300 border-b-dashed hover:border-slate-300 hover:border-solid focus:bg-white focus:border-emerald-600 focus:border-solid'
                                  }`}
                                />
                                <span className="text-xs text-slate-500">{item.jednostka}</span>
                              </div>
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

                {/* Pinned Total Footer — always fully visible, never clipped */}
                <div className="bg-slate-50 border-t-2 border-slate-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">
                      Ilość sztuk:
                    </span>
                    <div className="inline-flex items-center border border-slate-300 rounded-lg overflow-hidden bg-white">
                      <button
                        type="button"
                        onClick={() => handleQtyDelta(-1)}
                        disabled={numericQty <= 1}
                        className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 border-r border-slate-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                        aria-label="Zmniejsz ilość sztuk"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-10 h-10 sm:h-8 inline-flex items-center justify-center text-xs font-mono-num font-bold text-slate-900 bg-white">
                        {numericQty}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQtyDelta(1)}
                        className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 border-l border-slate-200 transition-colors"
                        aria-label="Zwiększ ilość sztuk"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    {hasManualOverrides && (
                      <button
                        type="button"
                        onClick={() => runCalculation()}
                        className="text-[11px] font-semibold text-amber-800 hover:text-amber-950 underline"
                      >
                        Przywróć
                      </button>
                    )}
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
        </section>

        {/* Column 3: Technical SVG Visualization — dedicated right-hand column matching CurtainSvgPreview */}
        <section
          className={`${!hasCalculated ? 'hidden lg:flex' : 'flex'} flex-col lg:h-full lg:min-h-0`}
        >
          {!hasCalculated ? (
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-5 flex flex-col items-center justify-center text-center gap-2 lg:h-full lg:min-h-0">
              <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center text-slate-400">
                <Ruler className="w-5 h-5" />
              </div>
              <div className="text-sm font-semibold text-slate-700">Wizualizacja produktu</div>
              <p className="text-xs text-slate-500 max-w-[220px]">
                Rysunek techniczny poszewki z wymiarami i suwakiem pojawi się po obliczeniu wyceny.
              </p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-xl shadow-xs p-3.5 flex flex-col lg:h-full lg:min-h-0">
              <div className="w-full flex items-center justify-between gap-2 pb-2.5 border-b border-slate-100 shrink-0">
                <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
                  Wizualizacja produktu
                </span>
                <span className="text-xs font-medium text-slate-500 truncate">
                  Poszewka · {Math.round(numericWidth)}×{Math.round(numericHeight)} cm ({numericQty}{' '}
                  {odmianaSztuka(numericQty)})
                </span>
              </div>

              <div className="flex-1 min-h-0 w-full flex items-center justify-center py-2">
                <PillowcaseSvgPreview
                  widthCm={numericWidth}
                  heightCm={numericHeight}
                  quantity={numericQty}
                  zipperSide={zipperSide}
                  layout={quoteLayout}
                  svgRef={svgRef}
                />
              </div>

              {/* Compact key dimensions summary strip — matches CurtainSvgPreview */}
              <div className="pt-2.5 border-t border-slate-100 grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-slate-600 shrink-0">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Szerokość:</span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    {Math.round(numericWidth)} cm
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Wysokość:</span>
                  <span className="font-mono-num font-semibold text-slate-900">
                    {Math.round(numericHeight)} cm
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Suwak:</span>
                  <span className="font-semibold text-emerald-800">
                    {zipperSide === 'dol' ? 'Na dole' : 'Z boku'}
                  </span>
                </div>
                {quoteLayout && (
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Belka:</span>
                    <span className="font-mono-num font-semibold text-slate-900">
                      {quoteLayout.boltWidthCm} cm
                    </span>
                  </div>
                )}
                {selectedFabric && (
                  <div className="col-span-2 flex items-center justify-between gap-2 pt-0.5 text-slate-500">
                    <span className="shrink-0">Tkanina:</span>
                    <span className="font-mono-num font-semibold text-slate-800 truncate">
                      {selectedFabric.referencja}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Print-Only Monochrome A4 Sheet (Unified Style) */}
      {hasCalculated && (
        <article className="single-print-sheet hidden print:flex print:flex-col print:h-[274mm] print:max-h-[274mm] print:overflow-hidden print:w-full print:bg-white print:text-black print:break-after-avoid">
          <PrintDocumentHeader
            badge="USŁUGA SZYCIA — POSZEWKA NA SUWAK"
            subtitle="Wycena i specyfikacja techniczna dla klienta"
            store={store}
            today={new Date().toLocaleDateString('pl-PL')}
            orderStatusText={
              activeOrderNumber ? `Nr zlecenia: #${activeOrderNumber}` : 'Wycena wstępna'
            }
          />

          <div className="flex-1 min-h-0 flex flex-col gap-2.5 py-2.5">
            <PrintSpecAndNotes
              titleLine={`Konfiguracja: Poszewka na suwak · ${Math.round(numericWidth)} × ${Math.round(numericHeight)} cm`}
              detailText={dimensionsSummary}
              notesText={notes}
            />

            <PrintCostTable
              items={quoteItems}
              totalAmount={totalAmount}
              totalLabel="SUMA BRUTTO:"
            />

            <PrintVisualFrame label="WIZUALIZACJA TECHNICZNA / SZKIC">
              <div className="w-full h-full max-w-[440px] flex items-center justify-center grayscale contrast-125">
                <PillowcaseSvgPreview
                  widthCm={numericWidth}
                  heightCm={numericHeight}
                  quantity={numericQty}
                  zipperSide={zipperSide}
                  layout={quoteLayout}
                />
              </div>
            </PrintVisualFrame>
          </div>

          <PrintFooterSignatures
            noteText="Wycena ma charakter kalkulacyjny na podstawie podanych wymiarów i wybranych materiałów. Prosimy o sprawdzenie wymiarów oraz pozycji kosztorysu przed akceptacją zlecenia."
            clientSignatureLabel="Podpis klienta (akceptacja wymiarów i kosztorysu)"
          />
        </article>
      )}

      {/* Modals */}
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
          summaryText={`Poszewka na suwak · ${numericWidth}×${numericHeight} cm · ${numericQty} ${odmianaSztuka(numericQty)} · ${formatPln(totalAmount)}`}
          saving={savingProject}
          canReplaceExisting={Boolean(canManageProjects && uid)}
          duplicateInfo={
            duplicateMatches
              ? {
                  orderNumber: duplicateMatches.orderNumber,
                  count: duplicateMatches.projects.length,
                  dateLabel: duplicateMatches.dateLabel,
                }
              : null
          }
          onSubmit={(e) => void handleSaveProject(e)}
          onClose={() => {
            setSaveModalOpen(false);
            setDuplicateMatches(null);
          }}
        />
      )}

      {scannerOpen && (
        <BarcodeScannerModal
          onDetected={(code) => {
            setScannerOpen(false);
            handleBarcodeResult(code);
          }}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
