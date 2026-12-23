import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ClipboardList,
  FileDown,
  Layers,
  Loader2,
  LogIn,
  Minus,
  PenLine,
  Plus,
  Printer,
  RotateCcw,
  Save,
  ScanBarcode,
  Search,
  Share2,
  ShoppingCart,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  CATEGORY_META,
  clampString,
  type CartProjectItem,
  type ProductCategory,
  type QuoteLineItem,
  type SavedProjectRecord,
  type StoreProduct,
  type StoreRecord,
} from '../types/domain';
import {
  formatLineItemQuantity,
  formatPln,
  odmianaSztuka,
  roundCurrency,
} from '../lib/quoteEngine';
import { filterAndRankProducts, MIN_SEARCH_QUERY_LENGTH } from '../lib/productSearch';
import { restoreSavedLineItem } from '../lib/savedProjectRestore';
import { buildSingleQuoteShareText, shareOrCopyQuoteText } from '../lib/quoteShare';
import { AdminNoteField } from './AdminNoteField';
import {
  extractTimestampMillis,
  findStoreProjectsByOrderNumber,
  saveProjectToStore,
} from '../services/firestoreService';
import { SaveProjectModal } from './SaveProjectModal';
import { CustomSketchPad } from './CustomSketchPad';
import { CustomPrintableSheet } from './CustomPrintableSheet';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { findProductByBarcode, playScanBeep } from '../lib/barcodeLookup';
import { useUsbBarcodeScanner } from '../hooks/useUsbBarcodeScanner';

type AdderTab = 'catalog' | 'services' | 'manual';
type CustomUnit = 'szt' | 'mb' | 'usł' | 'kpl' | 'godz';

const CUSTOM_UNITS: CustomUnit[] = ['szt', 'mb', 'usł', 'kpl', 'godz'];

interface CustomBaseItem {
  id: string;
  rowType: QuoteLineItem['rowType'];
  referencja: string;
  opis: string;
  cenaJednostkowa: number;
  /** Quantity per 1 piece of the order */
  baseQty: number;
  jednostka: string;
}

interface CustomUndoSnapshot {
  title: string;
  dimensionsText: string;
  notes: string;
  orderQty: number;
  baseItems: CustomBaseItem[];
  activeOrderNumber?: string;
  sketchImageUrl: string | null;
}

interface CustomServiceWorkspaceProps {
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

function defaultUnitForCategory(category: ProductCategory): CustomUnit {
  if (
    category === 'zaslony' ||
    category === 'firany' ||
    category === 'tasmymarszczace' ||
    category === 'tasmykolka'
  ) {
    return 'mb';
  }
  return 'szt';
}

function defaultRowTypeForCategory(category: ProductCategory): QuoteLineItem['rowType'] {
  if (category === 'zaslony' || category === 'firany') return 'tkanina';
  if (category === 'zaslonygotowe' || category === 'firanygotowe') return 'gotowiec';
  if (category === 'tasmymarszczace' || category === 'tasmykolka') return 'tasma';
  if (category === 'nici') return 'nici';
  if (category === 'kolkadozaslon') return 'kolka';
  return 'szycie';
}

function defaultUnitForServiceProduct(p: StoreProduct): CustomUnit {
  const label = `${p.nazwa || ''} ${p.opis || ''}`.toLowerCase();
  if (
    (label.includes('szycie') || label.includes('wszycie') || label.includes('obszycie')) &&
    !label.includes('szel')
  ) {
    return 'mb';
  }
  return 'szt';
}

function makeItemId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function parsePositiveDecimal(raw: string): number {
  const cleaned = raw.replace(',', '.').trim();
  if (!cleaned) return 0;
  const n = Number(cleaned);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

export function CustomServiceWorkspace({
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
}: CustomServiceWorkspaceProps) {
  const [title, setTitle] = useState('');
  const [dimensionsText, setDimensionsText] = useState('');
  const [notes, setNotes] = useState('');
  const [orderQty, setOrderQty] = useState<number>(1);
  const [baseItems, setBaseItems] = useState<CustomBaseItem[]>([]);

  // Item adder state
  const [adderTab, setAdderTab] = useState<AdderTab>('catalog');
  const [catalogQuery, setCatalogQuery] = useState('');
  const [selectedCatalogProduct, setSelectedCatalogProduct] = useState<StoreProduct | null>(null);
  const [selectedCatalogQty, setSelectedCatalogQty] = useState<string>('1');
  const [selectedCatalogUnit, setSelectedCatalogUnit] = useState<CustomUnit>('szt');

  // Manual item form
  const [manualOpis, setManualOpis] = useState('');
  const [manualRef, setManualRef] = useState('');
  const [manualUnit, setManualUnit] = useState<CustomUnit>('usł');
  const [manualPrice, setManualPrice] = useState('');
  const [manualQty, setManualQty] = useState('1');
  const [manualError, setManualError] = useState<string | null>(null);

  // Sketchpad state
  const [sketchImageUrl, setSketchImageUrl] = useState<string | null>(null);
  const [restoredSketchUrl, setRestoredSketchUrl] = useState<string | null>(null);
  const [sketchResetToken, setSketchResetToken] = useState(0);

  // Save & export state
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

  // Undo reset banner
  const [undoSnapshot, setUndoSnapshot] = useState<CustomUndoSnapshot | null>(null);
  const [cartAddedBanner, setCartAddedBanner] = useState<string | null>(null);
  const [shareDone, setShareDone] = useState<'shared' | 'copied' | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanNotice, setScanNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const quoteSectionRef = useRef<HTMLDivElement | null>(null);

  // Split products into catalog materials vs store service pricelist
  const catalogProducts = useMemo(
    () => products.filter((p) => p.category !== 'opcjeceny'),
    [products]
  );

  const serviceProducts = useMemo(
    () => products.filter((p) => p.category === 'opcjeceny'),
    [products]
  );

  const filteredCatalog = useMemo(
    () =>
      filterAndRankProducts(catalogProducts, catalogQuery, {
        limit: 24,
        minQueryLength: MIN_SEARCH_QUERY_LENGTH,
      }),
    [catalogProducts, catalogQuery]
  );

  // Compute scaled QuoteLineItems for display, save, print, and PDF
  const safeOrderQty = Math.max(1, Math.min(99, Math.round(orderQty || 1)));

  const quoteItems = useMemo<QuoteLineItem[]>(() => {
    return baseItems.map((item) => {
      const scaledRaw = item.baseQty * safeOrderQty;
      const ilosc =
        item.jednostka === 'mb'
          ? Math.round(scaledRaw * 100) / 100
          : Math.round(scaledRaw * 100) / 100;
      return {
        id: item.id,
        rowType: item.rowType,
        referencja: item.referencja,
        opis: item.opis,
        cenaJednostkowa: item.cenaJednostkowa,
        ilosc,
        jednostka: item.jednostka,
        editableQty: true,
        suma: roundCurrency(item.cenaJednostkowa * ilosc),
      };
    });
  }, [baseItems, safeOrderQty]);

  const totalAmount = useMemo(
    () => roundCurrency(quoteItems.reduce((acc, item) => acc + item.suma, 0)),
    [quoteItems]
  );

  // Restore saved custom project when opened from SavedProjectsModal
  useEffect(() => {
    if (!loadedProject) return;
    if (loadedProject.formData?.tryb !== 'niestandardowa') return;

    const fd = loadedProject.formData || {};
    const restoredQty = Math.max(1, Math.min(99, Math.round(Number(fd.iloscZamowienia) || 1)));
    setTitle(typeof fd.customTitle === 'string' ? fd.customTitle : '');
    setDimensionsText(typeof fd.customDimensions === 'string' ? fd.customDimensions : '');
    setNotes(typeof fd.uwagiKrawcowej === 'string' ? fd.uwagiKrawcowej : '');
    setOrderQty(restoredQty);
    setActiveOrderNumber(loadedProject.orderNumber);

    const restoredItems: CustomBaseItem[] = loadedProject.lineItems.map((li, idx) => {
      const parsed = restoreSavedLineItem(li, idx, 'custom_saved', true);
      return {
        id: parsed.id,
        rowType: parsed.rowType,
        referencja: parsed.referencja,
        opis: parsed.opis,
        cenaJednostkowa: parsed.cenaJednostkowa,
        baseQty: Math.round((parsed.ilosc / restoredQty) * 1000) / 1000,
        jednostka: parsed.jednostka,
      };
    });
    setBaseItems(restoredItems);

    const savedSketch =
      typeof fd.sketchImageDataUrl === 'string' && fd.sketchImageDataUrl.startsWith('data:image/')
        ? fd.sketchImageDataUrl
        : null;
    setSketchResetToken((t) => t + 1);
    setRestoredSketchUrl(savedSketch);
    setSketchImageUrl(savedSketch);
    setSaveFeedback(null);
    setUndoSnapshot(null);

    onClearLoadedProject();
  }, [loadedProject, onClearLoadedProject]);

  // Auto-dismiss undo banner after 8s
  useEffect(() => {
    if (!undoSnapshot) return;
    const timer = window.setTimeout(() => setUndoSnapshot(null), 8000);
    return () => window.clearTimeout(timer);
  }, [undoSnapshot]);

  // Auto-dismiss barcode scan toast after 4.5s
  useEffect(() => {
    if (!scanNotice) return;
    const timer = window.setTimeout(() => setScanNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [scanNotice]);

  const addBaseItem = (item: Omit<CustomBaseItem, 'id'>, idPrefix: string) => {
    if (baseItems.length >= BLUEPRINT_LIMITS.LINE_ITEMS_MAX) {
      setSaveFeedback({
        kind: 'error',
        text: `Maksymalnie można dodać ${BLUEPRINT_LIMITS.LINE_ITEMS_MAX} pozycji do jednego zlecenia.`,
      });
      return;
    }
    setBaseItems((prev) => [...prev, { ...item, id: makeItemId(idPrefix) }]);
    setSaveFeedback(null);
  };

  const handleSelectCatalogProduct = (p: StoreProduct) => {
    setSelectedCatalogProduct(p);
    setSelectedCatalogUnit(defaultUnitForCategory(p.category));
    setSelectedCatalogQty('1');
  };

  const handleQuickAddCatalogProduct = (p: StoreProduct) => {
    const unit = defaultUnitForCategory(p.category);
    const label = clampString(p.opis || p.nazwa || p.referencja, BLUEPRINT_LIMITS.OPIS_MAX);
    addBaseItem(
      {
        rowType: defaultRowTypeForCategory(p.category),
        referencja: clampString(p.referencja, BLUEPRINT_LIMITS.REF_MAX),
        opis: label,
        cenaJednostkowa: roundCurrency(Number(p.cena) || 0),
        baseQty: 1,
        jednostka: unit,
      },
      'cat'
    );
  };

  const handleConfirmSelectedCatalogAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCatalogProduct) return;
    const qty = parsePositiveDecimal(selectedCatalogQty);
    if (qty <= 0) return;

    const p = selectedCatalogProduct;
    const label = clampString(p.opis || p.nazwa || p.referencja, BLUEPRINT_LIMITS.OPIS_MAX);
    addBaseItem(
      {
        rowType: defaultRowTypeForCategory(p.category),
        referencja: clampString(p.referencja, BLUEPRINT_LIMITS.REF_MAX),
        opis: label,
        cenaJednostkowa: roundCurrency(Number(p.cena) || 0),
        baseQty: qty,
        jednostka: selectedCatalogUnit,
      },
      'cat'
    );
    setSelectedCatalogProduct(null);
    setSelectedCatalogQty('1');
  };

  const handleAddServiceProduct = (p: StoreProduct) => {
    const unit = defaultUnitForServiceProduct(p);
    const label = clampString(p.nazwa || p.opis || p.referencja, BLUEPRINT_LIMITS.OPIS_MAX);
    addBaseItem(
      {
        rowType: 'szycie',
        referencja: clampString(p.referencja, BLUEPRINT_LIMITS.REF_MAX),
        opis: label,
        cenaJednostkowa: roundCurrency(Number(p.cena) || 0),
        baseQty: 1,
        jednostka: unit,
      },
      'srv'
    );
  };

  const handleBarcodeScan = (rawCode: string, source: 'camera' | 'usb') => {
    const match = findProductByBarcode(products, rawCode);
    setScannerOpen(false);
    if (!match) {
      if (source === 'usb') playScanBeep('error');
      setScanNotice({
        kind: 'error',
        text: `Nie znaleziono kodu „${rawCode}” w katalogu sklepu ${store.numer}.`,
      });
      return;
    }

    const { product } = match;
    if (source === 'usb') playScanBeep('success');

    if (product.category === 'opcjeceny') {
      handleAddServiceProduct(product);
    } else {
      handleQuickAddCatalogProduct(product);
    }
    setScanNotice({
      kind: 'success',
      text: `Dodano z kodu: ${product.referencja} — ${product.opis || product.nazwa || ''}`,
    });
  };

  useUsbBarcodeScanner({
    enabled: !saveModalOpen && !scannerOpen,
    onScan: (code) => handleBarcodeScan(code, 'usb'),
  });

  const handleAddManualItem = (e: React.FormEvent) => {
    e.preventDefault();
    const opis = clampString(manualOpis, BLUEPRINT_LIMITS.OPIS_MAX);
    if (!opis) {
      setManualError('Wpisz nazwę lub opis pozycji.');
      return;
    }
    const price = roundCurrency(parsePositiveDecimal(manualPrice));
    const qty = parsePositiveDecimal(manualQty);
    if (qty <= 0) {
      setManualError('Ilość musi być większa od zera.');
      return;
    }

    setManualError(null);
    addBaseItem(
      {
        rowType: 'szycie',
        referencja: clampString(manualRef, BLUEPRINT_LIMITS.REF_MAX) || '—',
        opis,
        cenaJednostkowa: price,
        baseQty: qty,
        jednostka: manualUnit,
      },
      'man'
    );
    setManualOpis('');
    setManualRef('');
    setManualPrice('');
    setManualQty('1');
  };

  const handleUpdateRowPrice = (id: string, rawVal: string) => {
    const nextPrice = parsePositiveDecimal(rawVal);
    setBaseItems((prev) =>
      prev.map((item) =>
        item.id === id ? { ...item, cenaJednostkowa: nextPrice } : item
      )
    );
  };

  const handleUpdateRowQty = (id: string, rawVal: string) => {
    const nextDisplayedQty = parsePositiveDecimal(rawVal);
    const nextBaseQty = nextDisplayedQty / safeOrderQty;
    setBaseItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, baseQty: nextBaseQty } : item))
    );
  };

  const handleRemoveRow = (id: string) => {
    setBaseItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleReset = () => {
    const hasAnything = Boolean(
      title.trim() ||
        dimensionsText.trim() ||
        notes.trim() ||
        baseItems.length > 0 ||
        sketchImageUrl ||
        orderQty !== 1
    );

    if (hasAnything) {
      setUndoSnapshot({
        title,
        dimensionsText,
        notes,
        orderQty: safeOrderQty,
        baseItems,
        activeOrderNumber,
        sketchImageUrl,
      });
    }

    setTitle('');
    setDimensionsText('');
    setNotes('');
    setOrderQty(1);
    setBaseItems([]);
    setSelectedCatalogProduct(null);
    setCatalogQuery('');
    setManualOpis('');
    setManualRef('');
    setManualPrice('');
    setManualQty('1');
    setManualError(null);
    setActiveOrderNumber(undefined);
    setSaveFeedback(null);
    setRestoredSketchUrl(null);
    setSketchImageUrl(null);
    setSketchResetToken((t) => t + 1);
  };

  const handleUndoReset = () => {
    if (!undoSnapshot) return;
    setTitle(undoSnapshot.title);
    setDimensionsText(undoSnapshot.dimensionsText);
    setNotes(undoSnapshot.notes);
    setOrderQty(undoSnapshot.orderQty);
    setBaseItems(undoSnapshot.baseItems);
    setActiveOrderNumber(undoSnapshot.activeOrderNumber);
    setSketchResetToken((t) => t + 1);
    setRestoredSketchUrl(undoSnapshot.sketchImageUrl);
    setSketchImageUrl(undoSnapshot.sketchImageUrl);
    setUndoSnapshot(null);
  };

  const handleExportPdf = async () => {
    if (quoteItems.length === 0 || exportingPdf) return;
    setExportingPdf(true);
    try {
      const { exportCustomQuoteToPdf } = await import('../lib/pdfExport');
      await exportCustomQuoteToPdf({
        storeName: store.nazwa,
        storeNumer: store.numer,
        orderNumber: activeOrderNumber,
        title: clampString(title, 160),
        dimensionsText: clampString(dimensionsText, 160),
        quantity: safeOrderQty,
        seamstressNotes: clampString(notes, BLUEPRINT_LIMITS.UWAGI_MAX) || undefined,
        items: quoteItems,
        totalAmount,
        sketchImageUrl,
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

  const handlePrintA4 = () => {
    if (quoteItems.length === 0) return;
    document.body.classList.remove('printing-cart');
    window.print();
  };

  const handleAddToCart = () => {
    if (!onAddToCart || quoteItems.length === 0) return;
    const cleanTitle = clampString(title, 120) || 'Usługa krawiecka niestandardowa';
    const cleanDims = clampString(dimensionsText, 160);
    const cleanNotes = clampString(notes, BLUEPRINT_LIMITS.UWAGI_MAX);
    const summaryParts = [
      cleanDims ? `Wymiary: ${cleanDims}` : null,
      `Ilość: ${safeOrderQty} ${odmianaSztuka(safeOrderQty)}`,
    ].filter(Boolean);

    const editDraft: Record<string, unknown> = {
      tryb: 'niestandardowa',
      customTitle: clampString(title, 160),
      customDimensions: clampString(dimensionsText, 160),
      uwagiKrawcowej: cleanNotes,
      iloscZamowienia: safeOrderQty,
    };
    onAddToCart({
      id: `cart_custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      label: cleanTitle,
      kind: 'niestandardowa',
      type: 'Zasłony',
      style: 'Żabki',
      dimensionsSummary: summaryParts.join(' · '),
      quantity: safeOrderQty,
      seamstressNotes: cleanNotes || undefined,
      lineItems: quoteItems.map((li) => ({ ...li })),
      totalAmount,
      previewImageDataUrl: sketchImageUrl || null,
      previewAspectRatio: 1.5,
      editDraft,
      addedAt: Date.now(),
    });
    setCartAddedBanner(`Dodano „${cleanTitle}” do koszyka klienta.`);
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSaveProjects || !uid) {
      setSaveModalOpen(false);
      onRequestLogin();
      return;
    }
    const canModifyExisting = Boolean(canManageProjects && uid);
    const effectiveUid = uid;
    const cleanNum = orderNumber.trim();
    if (!BLUEPRINT_LIMITS.ORDER_NUMBER_REGEX.test(cleanNum)) {
      setSaveFeedback({
        kind: 'error',
        text: 'Numer zlecenia musi składać się dokładnie z 6 cyfr (np. 123456).',
      });
      return;
    }
    if (quoteItems.length === 0) {
      setSaveFeedback({
        kind: 'error',
        text: 'Dodaj co najmniej jedną pozycję do kosztorysu przed zapisem.',
      });
      return;
    }

    setSavingProject(true);
    setSaveFeedback(null);
    try {
      const confirmedReplace =
        duplicateMatches && duplicateMatches.orderNumber === cleanNum
          ? duplicateMatches.projects
          : null;

      if (!confirmedReplace) {
        const existingWithNum = await findStoreProjectsByOrderNumber(store.id, cleanNum);
        if (existingWithNum.length > 0) {
          const latestMs = extractTimestampMillis(existingWithNum[0].createdAt);
          const dateLabel = latestMs
            ? new Date(latestMs).toLocaleDateString('pl-PL')
            : 'dzisiaj';
          setDuplicateMatches({
            orderNumber: cleanNum,
            projects: existingWithNum,
            dateLabel,
          });
          setSavingProject(false);
          return;
        }
      }

      // Include sketch in Firestore only when safely under document size budget
      const sketchFitsInDb = Boolean(sketchImageUrl && sketchImageUrl.length <= 280_000);

      await saveProjectToStore({
        storeId: store.id,
        storeName: `${store.numer} ${store.nazwa}`,
        orderNumber: cleanNum,
        // Rule-compatible placeholders; custom metadata lives inside formData
        type: 'Zasłony',
        style: 'Żabki',
        formData: {
          tryb: 'niestandardowa',
          customTitle: clampString(title, 160),
          customDimensions: clampString(dimensionsText, 160),
          uwagiKrawcowej: clampString(notes, BLUEPRINT_LIMITS.UWAGI_MAX),
          iloscZamowienia: safeOrderQty,
          workflowStatus: 'nowe',
          ...(customerLabel.trim() ? { opisKlienta: clampString(customerLabel, 60) } : {}),
          ...(/^\d{4}-\d{2}-\d{2}$/.test(pickupDate.trim()) ? { pickupDate: pickupDate.trim() } : {}),
          ...(sketchFitsInDb && sketchImageUrl ? { sketchImageDataUrl: sketchImageUrl } : {}),
        },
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
        replaceExistingProjects: canModifyExisting && confirmedReplace ? confirmedReplace : [],
      });

      setActiveOrderNumber(cleanNum);
      setOrderNumber('');
      setDuplicateMatches(null);
      setSaveModalOpen(false);
      setSaveFeedback({
        kind: 'success',
        text:
          sketchImageUrl && !sketchFitsInDb
            ? `Zlecenie #${cleanNum} zapisane (zdjęcie było zbyt duże do zapisu w chmurze — wydrukuj lub pobierz PDF).`
            : confirmedReplace
              ? canModifyExisting
                ? `Zastąpiono zlecenie #${cleanNum} w bazie sklepu.`
                : `Zapisano nową wersję zlecenia #${cleanNum} w bazie sklepu.`
              : `Zapisano zlecenie #${cleanNum} w bazie sklepu.`,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setSaveFeedback({
        kind: 'error',
        text:
          rawMsg.includes('Missing or insufficient permissions') || rawMsg.includes('permission-denied')
            ? 'Brak uprawnień do zapisu w tym sklepie. Zaloguj się ponownie lub skontaktuj z administratorem.'
            : rawMsg || 'Nie udało się zapisać zlecenia.',
      });
    } finally {
      setSavingProject(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0 print:block print:h-auto">
      {/* Compact Workspace Top Bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackToMenu}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg shadow-2xs transition-colors shrink-0"
            title="Wróć do menu wyboru usług"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
            <span>Menu</span>
          </button>
          <div className="min-w-0 flex items-baseline gap-2 flex-wrap">
            <h1 className="font-display text-base sm:text-lg font-bold text-slate-900 tracking-tight truncate">
              Usługa niestandardowa
            </h1>
            <span className="hidden sm:inline text-xs text-slate-500 truncate">
              Sklep <strong className="text-slate-700">{store.numer} {store.nazwa}</strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg shadow-2xs transition-colors"
            title="Wyczyść formularz, kosztorys i szkic"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Wyczyść</span>
          </button>
        </div>
      </div>

      {/* Barcode Scan Toast Feedback */}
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
            className="p-0.5 hover:opacity-70 shrink-0"
            aria-label="Zamknij komunikat skanera"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Undo Reset Floating Bottom Toast */}
      {undoSnapshot && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100vw-1.5rem)] max-w-md bg-slate-900 border border-slate-700 text-white rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs shadow-xl"
        >
          <span>Wyczyszczono formularz i szkic usługi niestandardowej.</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleUndoReset}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 font-semibold bg-white hover:bg-slate-100 text-slate-900 rounded-lg transition-colors whitespace-nowrap"
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>Cofnij</span>
            </button>
            <button
              type="button"
              onClick={() => setUndoSnapshot(null)}
              className="p-1 text-slate-400 hover:text-white"
              aria-label="Zamknij powiadomienie"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Single-page Monochrome A4 Printout (visible ONLY when printing) */}
      <CustomPrintableSheet
        store={store}
        orderNumber={activeOrderNumber}
        title={title}
        dimensionsText={dimensionsText}
        notes={notes}
        quantity={safeOrderQty}
        items={quoteItems}
        totalAmount={totalAmount}
        sketchImageUrl={sketchImageUrl}
      />

      {/* 3-Column Viewport-Locked Desktop Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(300px,1.02fr)_minmax(360px,1.22fr)_minmax(270px,1fr)] gap-3 lg:flex-1 lg:min-h-0 items-stretch print:hidden">
        {/* COLUMN 1: Custom Order Form & Item Adder */}
        <section className="bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col lg:h-full lg:min-h-0 overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
            <span className="text-sm font-semibold text-slate-900">Parametry i pozycje</span>
            {catalogLoading && (
              <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
                <Loader2 className="w-3 h-3 animate-spin" />
                Katalog...
              </span>
            )}
          </div>

          <div className="p-3.5 space-y-3 flex-1 lg:min-h-0 lg:overflow-y-auto">
            {/* Order Name & Optional Dimensions */}
            <div className="space-y-2">
              <div>
                <label
                  htmlFor="custom-order-title"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Nazwa / opis zlecenia
                </label>
                <input
                  id="custom-order-title"
                  type="text"
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="np. Obrus 160×240 z podwinięciem, poszewka z zamkiem..."
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
              <div>
                <label
                  htmlFor="custom-order-dims"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  Wymiary / parametry
                </label>
                <input
                  id="custom-order-dims"
                  type="text"
                  maxLength={160}
                  value={dimensionsText}
                  onChange={(e) => setDimensionsText(e.target.value)}
                  placeholder="np. 160 × 240 cm, podwinięcie 2 cm, zamek kryty 40 cm"
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            </div>

            {/* 3-Tab Item Adder */}
            <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-2.5 space-y-2.5">
              <div className="grid grid-cols-3 gap-1 bg-white p-1 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setAdderTab('catalog')}
                  className={`py-1.5 px-2 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1 transition-colors ${
                    adderTab === 'catalog'
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>Katalog</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAdderTab('services')}
                  className={`py-1.5 px-2 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1 transition-colors ${
                    adderTab === 'services'
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <ClipboardList className="w-3.5 h-3.5 shrink-0" />
                  <span>Usługi</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAdderTab('manual')}
                  className={`py-1.5 px-2 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1 transition-colors ${
                    adderTab === 'manual'
                      ? 'bg-emerald-700 text-white shadow-2xs'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <PenLine className="w-3.5 h-3.5 shrink-0" />
                  <span>Własna</span>
                </button>
              </div>

              {/* TAB 1: Store Product Catalog */}
              {adderTab === 'catalog' && (
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-autocomplete="list"
                      data-form-type="other"
                      data-usb-direct="true"
                      value={catalogQuery}
                      onChange={(e) => setCatalogQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const trimmed = catalogQuery.trim();
                          if (!trimmed) return;
                          e.preventDefault();
                          const match = findProductByBarcode(products, trimmed);
                          if (match) {
                            handleBarcodeScan(trimmed, 'usb');
                            setCatalogQuery('');
                          } else if (filteredCatalog.length === 1) {
                            handleQuickAddCatalogProduct(filteredCatalog[0]);
                            setCatalogQuery('');
                          }
                        }
                      }}
                      placeholder="Wpisz min. 3 znaki (ref., nazwa lub EAN)..."
                      className="w-full pl-8 pr-8 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                    {catalogQuery ? (
                      <button
                        type="button"
                        onClick={() => setCatalogQuery('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                        aria-label="Wyczyść wyszukiwanie"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded transition-colors"
                        title="Zeskanuj kod EAN z etykiety"
                        aria-label="Zeskanuj kod EAN"
                      >
                        <ScanBarcode className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Quick qty bar when a catalog product is selected */}
                  {selectedCatalogProduct && (
                    <form
                      onSubmit={handleConfirmSelectedCatalogAdd}
                      className="bg-emerald-50/90 border border-emerald-200 rounded-lg p-2 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-emerald-950 truncate">
                            {selectedCatalogProduct.opis || selectedCatalogProduct.nazwa}
                          </div>
                          <div className="text-[11px] text-emerald-800 font-mono-num">
                            Ref: {selectedCatalogProduct.referencja} · {formatPln(selectedCatalogProduct.cena)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setSelectedCatalogProduct(null)}
                          className="text-emerald-700 hover:text-emerald-950 p-0.5"
                          aria-label="Anuluj wybór"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step="any"
                          min="0.01"
                          value={selectedCatalogQty}
                          onChange={(e) => setSelectedCatalogQty(e.target.value)}
                          className="w-20 px-2 py-1 text-xs font-mono-num bg-white border border-emerald-300 rounded-md focus:outline-none focus:border-emerald-600"
                          aria-label="Ilość"
                        />
                        <select
                          value={selectedCatalogUnit}
                          onChange={(e) => setSelectedCatalogUnit(e.target.value as CustomUnit)}
                          className="px-2 py-1 text-xs bg-white border border-emerald-300 rounded-md focus:outline-none focus:border-emerald-600"
                          aria-label="Jednostka"
                        >
                          {CUSTOM_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="flex-1 py-1 px-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md inline-flex items-center justify-center gap-1"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Dodaj</span>
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Search results list */}
                  <div className="max-h-44 overflow-y-auto divide-y divide-slate-100 bg-white border border-slate-200 rounded-lg">
                    {catalogQuery.trim().length < MIN_SEARCH_QUERY_LENGTH ? (
                      <div className="p-3 text-center text-xs text-slate-500">
                        Wpisz co najmniej 3 znaki (ref., nazwę lub zeskanuj EAN), aby wyświetlić produkty.
                      </div>
                    ) : filteredCatalog.length === 0 ? (
                      <div className="p-3 text-center text-xs text-slate-500">
                        {catalogProducts.length === 0
                          ? 'Brak produktów w katalogu sklepu.'
                          : 'Nie znaleziono pasujących produktów.'}
                      </div>
                    ) : (
                      filteredCatalog.map((p) => {
                        const isSelected = selectedCatalogProduct?.id === p.id;
                        return (
                          <div
                            key={p.id}
                            className={`px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs transition-colors ${
                              isSelected ? 'bg-emerald-50/70' : 'hover:bg-slate-50'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleSelectCatalogProduct(p)}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="font-medium text-slate-900 truncate">
                                {p.opis || p.nazwa || p.referencja}
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                                <span className="font-mono-num font-semibold text-slate-700">
                                  {p.referencja}
                                </span>
                                <span>·</span>
                                <span>{CATEGORY_META[p.category]?.shortLabel}</span>
                                <span>·</span>
                                <span className="font-mono-num text-emerald-700 font-semibold">
                                  {formatPln(p.cena)}
                                </span>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleQuickAddCatalogProduct(p)}
                              className="shrink-0 min-h-[28px] px-2 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md inline-flex items-center gap-0.5"
                              title="Dodaj 1 jednostkę od razu do kosztorysu"
                            >
                              <Plus className="w-3 h-3" />
                              <span>1</span>
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              {/* TAB 2: Store Service Pricelist (opcjeceny) */}
              {adderTab === 'services' && (
                <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 bg-white border border-slate-200 rounded-lg">
                  {serviceProducts.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-500">
                      Brak pozycji w cenniku usług sklepu. Użyj zakładki „Własna”.
                    </div>
                  ) : (
                    serviceProducts.map((p) => (
                      <div
                        key={p.id}
                        className="px-2.5 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-900 truncate">
                            {p.nazwa || p.opis || p.referencja}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono-num">
                            {p.referencja} ·{' '}
                            <strong className="text-emerald-700">{formatPln(p.cena)}</strong>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddServiceProduct(p)}
                          className="shrink-0 min-h-[28px] px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md inline-flex items-center gap-1"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Dodaj</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}

              {/* TAB 3: Manual Custom Line Item */}
              {adderTab === 'manual' && (
                <form onSubmit={handleAddManualItem} className="space-y-2">
                  <div>
                    <input
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.OPIS_MAX}
                      value={manualOpis}
                      onChange={(e) => {
                        setManualOpis(e.target.value);
                        if (manualError) setManualError(null);
                      }}
                      placeholder="Opis pozycji (np. Wszycie zamka, szycie obrusu)"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.REF_MAX}
                      value={manualRef}
                      onChange={(e) => setManualRef(e.target.value)}
                      placeholder="Ref. (opcjonalnie)"
                      className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                    />
                    <select
                      value={manualUnit}
                      onChange={(e) => setManualUnit(e.target.value as CustomUnit)}
                      className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      aria-label="Jednostka"
                    >
                      <option value="usł">usł (usługa)</option>
                      <option value="szt">szt (sztuki)</option>
                      <option value="mb">mb (metry bieżące)</option>
                      <option value="kpl">kpl (komplet)</option>
                      <option value="godz">godz (roboczogodzina)</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                        Cena jedn. (zł)
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={manualPrice}
                        onChange={(e) => setManualPrice(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                        Ilość ({manualUnit})
                      </label>
                      <input
                        type="number"
                        step="any"
                        min="0.01"
                        value={manualQty}
                        onChange={(e) => {
                          setManualQty(e.target.value);
                          if (manualError) setManualError(null);
                        }}
                        className="w-full px-2.5 py-1.5 text-xs font-mono-num bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
                      />
                    </div>
                  </div>
                  {manualError && (
                    <div className="text-[11px] text-rose-700 font-medium">{manualError}</div>
                  )}
                  <button
                    type="submit"
                    className="w-full py-1.5 px-3 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Dodaj pozycję do kosztorysu</span>
                  </button>
                </form>
              )}
            </div>

            {/* Ilość sztuk (compact inline stepper right above Uwagi) */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100">
              <span className="text-xs font-semibold text-slate-700">Ilość sztuk</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setOrderQty((q) => Math.max(1, q - 1))}
                  disabled={safeOrderQty <= 1}
                  className="w-7 h-7 flex items-center justify-center rounded-md border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700"
                  aria-label="Zmniejsz ilość sztuk"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  type="number"
                  min={1}
                  max={99}
                  value={safeOrderQty}
                  onChange={(e) => {
                    const n = parseInt(e.target.value, 10);
                    setOrderQty(Number.isFinite(n) ? Math.max(1, Math.min(99, n)) : 1);
                  }}
                  className="w-12 text-center py-1 text-xs font-mono-num font-bold border border-slate-300 rounded-md focus:outline-none focus:border-emerald-600"
                  aria-label="Ilość sztuk"
                />
                <button
                  type="button"
                  onClick={() => setOrderQty((q) => Math.min(99, q + 1))}
                  disabled={safeOrderQty >= 99}
                  className="w-7 h-7 flex items-center justify-center rounded-md border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40 text-slate-700"
                  aria-label="Zwiększ ilość sztuk"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs text-slate-500 min-w-[44px]">
                  {odmianaSztuka(safeOrderQty)}
                </span>
              </div>
            </div>

            {/* Restored seamstress order notes */}
            <div className="space-y-1">
              <label
                htmlFor="custom-uwagi-krawcowej"
                className="block text-[11px] font-semibold text-slate-700"
              >
                Uwagi dla krawcowej (na wydruk zlecenia)
              </label>
              <textarea
                id="custom-uwagi-krawcowej"
                rows={2}
                maxLength={BLUEPRINT_LIMITS.UWAGI_MAX}
                value={notes}
                onChange={(e) => setNotes(e.target.value.slice(0, BLUEPRINT_LIMITS.UWAGI_MAX))}
                placeholder="np. sposób wykończenia, lamówka, nić..."
                className="w-full px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-lg bg-white resize-none h-[52px] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            {/* Persistent diagnostic admin note (auto-expanded when saved note exists) */}
            <AdminNoteField
              id="custom-admin-notes"
              storeId={store.id}
              noteKey="custom_service"
              scopeLabel="Usługa niestandardowa"
              uid={uid}
              canClear={Boolean(isAdmin)}
              defaultCollapsedWhenEmpty
              textareaClassName="h-[52px]"
            />
          </div>
        </section>

        {/* COLUMN 2: Interactive Cost Breakdown Table */}
        <section
          ref={quoteSectionRef}
          className="bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col lg:h-full lg:min-h-0 overflow-hidden"
        >
          {/* Header with Save / PDF / A4 */}
          <div className="px-3.5 py-2.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-semibold text-slate-900">Kosztorys</span>
              {activeOrderNumber && (
                <span className="text-[11px] font-mono-num font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                  #{activeOrderNumber}
                </span>
              )}
              {safeOrderQty > 1 && quoteItems.length > 0 && (
                <span className="text-[11px] font-mono-num font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                  × {safeOrderQty} szt.
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {onAddToCart && (
                <button
                  type="button"
                  disabled={quoteItems.length === 0}
                  onClick={handleAddToCart}
                  className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
                  title="Dodaj tę usługę do koszyka klienta, aby połączyć ją z innymi projektami"
                >
                  <ShoppingCart className="w-3.5 h-3.5" />
                  <span>Do koszyka</span>
                </button>
              )}
              {canSaveProjects ? (
                <button
                  type="button"
                  disabled={quoteItems.length === 0}
                  onClick={() => {
                    setDuplicateMatches(null);
                    setOrderNumber(activeOrderNumber || '');
                    setSaveModalOpen(true);
                  }}
                  className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-40 rounded-lg transition-colors"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Zapisz</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={quoteItems.length === 0}
                  onClick={onRequestLogin}
                  className="min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-40 border border-emerald-300 rounded-lg transition-colors whitespace-nowrap"
                  title="Zaloguj się na konto sklepu, aby zapisać zlecenie w bazie"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Zaloguj, aby zapisać</span>
                </button>
              )}
              <button
                type="button"
                disabled={quoteItems.length === 0 || exportingPdf}
                onClick={() => void handleExportPdf()}
                className="min-h-[30px] inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-40 border border-slate-200 rounded-lg transition-colors"
                title="Pobierz czarno-białe PDF (1 strona A4)"
              >
                {exportingPdf ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                <span>PDF</span>
              </button>
              <button
                type="button"
                disabled={quoteItems.length === 0}
                onClick={() => {
                  const text = buildSingleQuoteShareText({
                    storeNumer: store.numer,
                    storeName: store.nazwa,
                    orderNumber: activeOrderNumber,
                    serviceLabel: title.trim() || 'Usługa niestandardowa',
                    dimensionsSummary: [dimensionsText.trim(), `Ilość: ${safeOrderQty} szt.`]
                      .filter(Boolean)
                      .join(' · '),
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
                className="min-h-[30px] inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-40 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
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
                disabled={quoteItems.length === 0}
                onClick={handlePrintA4}
                className="min-h-[30px] inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-40 border border-slate-200 rounded-lg transition-colors"
                title="Drukuj czarno-białą kartkę A4 (1/1)"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>A4</span>
              </button>
            </div>
          </div>

          {cartAddedBanner && (
            <div
              role="status"
              aria-live="polite"
              className="mx-3.5 mt-2.5 px-3 py-2 text-xs rounded-lg border bg-emerald-50 border-emerald-200 text-emerald-950 shrink-0 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex items-center gap-1.5 min-w-0">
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
                  className="p-0.5 text-emerald-700/70 hover:text-emerald-900 shrink-0"
                  aria-label="Zamknij"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {saveFeedback && (
            <div
              role={saveFeedback.kind === 'error' ? 'alert' : 'status'}
              aria-live="polite"
              className={`mx-3.5 mt-2.5 px-3 py-2 text-xs rounded-lg border shrink-0 flex items-center justify-between gap-2 ${
                saveFeedback.kind === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <span>{saveFeedback.text}</span>
              <button
                type="button"
                onClick={() => setSaveFeedback(null)}
                className="opacity-60 hover:opacity-100"
                aria-label="Zamknij komunikat"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Scrollable Quote Items Area */}
          <div className="flex-1 min-h-[220px] lg:min-h-0 overflow-y-auto">
            {quoteItems.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center p-6 text-center space-y-2">
                <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400">
                  <ClipboardList className="w-5 h-5" />
                </div>
                <div className="text-sm font-semibold text-slate-700">Kosztorys jest pusty</div>
                <p className="text-xs text-slate-500 max-w-xs leading-relaxed">
                  Wybierz materiały z katalogu sklepu, dodaj usługi z cennika lub wpisz własną pozycję po lewej stronie.
                </p>
              </div>
            ) : (
              <>
                {/* Mobile Stacked Cards */}
                <div className="sm:hidden divide-y divide-slate-100">
                  {quoteItems.map((item) => (
                    <div key={item.id} className="p-3 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 leading-snug">
                            {item.opis}
                          </div>
                          <div className="text-[11px] font-mono-num text-slate-500">
                            Ref: {item.referencja || '—'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveRow(item.id)}
                          className="p-1 text-slate-400 hover:text-rose-600"
                          aria-label={`Usuń ${item.opis}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="grid grid-cols-3 gap-2 items-end">
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">Cena (zł)</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.cenaJednostkowa}
                            onChange={(e) => handleUpdateRowPrice(item.id, e.target.value)}
                            className="w-full px-2 py-1 text-xs font-mono-num border border-slate-300 rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-slate-500 mb-0.5">
                            Ilość ({item.jednostka})
                          </label>
                          <input
                            type="number"
                            step="any"
                            min="0"
                            value={item.ilosc}
                            onChange={(e) => handleUpdateRowQty(item.id, e.target.value)}
                            className="w-full px-2 py-1 text-xs font-mono-num border border-slate-300 rounded-md"
                          />
                        </div>
                        <div className="text-right pb-1">
                          <div className="text-[10px] text-slate-500">Suma</div>
                          <div className="text-xs font-mono-num font-bold text-slate-900">
                            {formatPln(item.suma)}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Desktop Table */}
                <table className="hidden sm:table w-full text-left border-collapse text-xs">
                  <thead className="sticky top-0 z-10 bg-slate-50 border-b border-slate-200 text-[10.5px] font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="py-2 pl-3 pr-1.5 w-20">Ref.</th>
                      <th className="py-2 px-1.5">Opis pozycji</th>
                      <th className="py-2 px-1.5 w-20 text-right">Cena</th>
                      <th className="py-2 px-1.5 w-24 text-right">Ilość</th>
                      <th className="py-2 px-1.5 w-22 text-right">Wartość</th>
                      <th className="py-2 pl-1 pr-2.5 w-8" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {quoteItems.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="py-2 pl-3 pr-1.5 font-mono-num text-[11px] font-semibold text-slate-600 whitespace-nowrap">
                          {item.referencja || '—'}
                        </td>
                        <td className="py-2 px-1.5 font-medium text-slate-900 leading-snug">
                          {item.opis}
                        </td>
                        <td className="py-1.5 px-1.5 text-right">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={item.cenaJednostkowa}
                            onChange={(e) => handleUpdateRowPrice(item.id, e.target.value)}
                            aria-label={`Cena ${item.opis}`}
                            className="w-18 text-right px-1.5 py-1 text-xs font-mono-num border border-slate-200 hover:border-slate-300 focus:border-emerald-600 rounded bg-white focus:outline-none"
                          />
                        </td>
                        <td className="py-1.5 px-1.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1">
                            <input
                              type="number"
                              step="any"
                              min="0"
                              value={item.ilosc}
                              onChange={(e) => handleUpdateRowQty(item.id, e.target.value)}
                              aria-label={`Ilość ${item.opis}`}
                              className="w-14 text-right px-1.5 py-1 text-xs font-mono-num border border-slate-200 hover:border-slate-300 focus:border-emerald-600 rounded bg-white focus:outline-none"
                            />
                            <span className="text-[11px] text-slate-500 min-w-[22px] text-left">
                              {item.jednostka}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-1.5 text-right font-mono-num font-bold text-slate-900 whitespace-nowrap">
                          {formatPln(item.suma)}
                        </td>
                        <td className="py-1.5 pl-1 pr-2.5 text-right">
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(item.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors"
                            title="Usuń pozycję"
                            aria-label={`Usuń ${item.opis}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>

          {/* Pinned Quote Footer */}
          <div className="px-3.5 py-2.5 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-slate-600">Ilość:</span>
              <button
                type="button"
                onClick={() => setOrderQty((q) => Math.max(1, q - 1))}
                disabled={safeOrderQty <= 1}
                className="w-6 h-6 flex items-center justify-center rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700"
                aria-label="Zmniejsz ilość"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="font-mono-num text-xs font-bold text-slate-900 min-w-[20px] text-center">
                {safeOrderQty}
              </span>
              <button
                type="button"
                onClick={() => setOrderQty((q) => Math.min(99, q + 1))}
                disabled={safeOrderQty >= 99}
                className="w-6 h-6 flex items-center justify-center rounded border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700"
                aria-label="Zwiększ ilość"
              >
                <Plus className="w-3 h-3" />
              </button>
              <span className="text-xs text-slate-500 hidden sm:inline">
                {odmianaSztuka(safeOrderQty)}
              </span>
            </div>

            <div className="text-right">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                Suma całkowita
              </div>
              <div className="font-mono-num text-lg font-extrabold text-emerald-700 leading-tight">
                {formatPln(totalAmount)}
              </div>
            </div>
          </div>
        </section>

        {/* COLUMN 3: Hybrid Sketchpad + Photo Upload */}
        <section className="lg:h-full lg:min-h-0">
          <CustomSketchPad
            restoredImageUrl={restoredSketchUrl}
            resetToken={sketchResetToken}
            onChangeImage={setSketchImageUrl}
          />
        </section>
      </div>

      {/* Save Order Modal */}
      {saveModalOpen && (
        <SaveProjectModal
          orderNumber={orderNumber}
          onOrderNumberChange={(val) => {
            setOrderNumber(val);
            if (duplicateMatches && duplicateMatches.orderNumber !== val) {
              setDuplicateMatches(null);
            }
          }}
          customerLabel={customerLabel}
          onCustomerLabelChange={setCustomerLabel}
          pickupDate={pickupDate}
          onPickupDateChange={setPickupDate}
          summaryText={`${title.trim() || 'Usługa niestandardowa'} · ${quoteItems.length} poz. · ${formatPln(totalAmount)}`}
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
          onSubmit={handleSaveProject}
          onClose={() => {
            setSaveModalOpen(false);
            setDuplicateMatches(null);
          }}
        />
      )}

      {/* Camera & USB Barcode Scanner Modal */}
      {scannerOpen && (
        <BarcodeScannerModal
          subtitle="Zeskanowany produkt od razu trafi do kosztorysu"
          onDetected={(code) => handleBarcodeScan(code, 'camera')}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
