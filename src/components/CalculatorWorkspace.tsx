import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calculator,
  Check,
  FileDown,
  Loader2,
  Minus,
  Plus,
  Printer,
  RotateCcw,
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
import { buildSingleQuoteShareText, shareOrCopyQuoteText } from '../lib/quoteShare';
import {
  BLUEPRINT_LIMITS,
  buildCalculatorAdminNoteKey,
  clampString,
  type CalculationFormula,
  type CalculatorFormState,
  type CartProjectItem,
  type CurtainStyle,
  type CurtainType,
  type NumericFormInput,
  type QuoteLineItem,
  type SavedProjectRecord,
  type SelectedThreadItem,
  type StoreProduct,
  type StoreRecord,
} from '../types/domain';
import {
  calculateSewingQuote,
  formatLineItemQuantity,
  formatPln,
  odmianaSztuka,
  recalculateLineItem,
  roundCurrency,
} from '../lib/quoteEngine';
import {
  filterAndRankProducts,
  getKolkaColorLabel,
  getTasmaKolkaShortLabel,
  MIN_SEARCH_QUERY_LENGTH,
} from '../lib/productSearch';
import {
  extractTimestampMillis,
  findStoreProjectsByOrderNumber,
  saveProjectToStore,
} from '../services/firestoreService';
import { restoreSavedLineItem } from '../lib/savedProjectRestore';
import {
  checkFabricBoltLimits,
  getTapeGatheredWidthCm,
  isDualPrintCurtainConfig,
  parseReadyMadeDimensions,
  resolveShorteningTier,
  usesBottomHemField,
} from '../lib/tailorChecks';
import { SEED_READY_MADE_PRODUCTS } from '../data/readyMadeSeed';
import {
  getTailoringService,
  serviceIdFromMode,
  type TailoringServiceId,
} from '../data/serviceRegistry';
import { CurtainSvgPreview, getEyeletGatheredRangeCm } from './CurtainSvgPreview';
import { PrintableQuoteSheet } from './PrintableQuoteSheet';
import { ThreadPickerModal } from './ThreadPickerModal';
import { SaveProjectModal } from './SaveProjectModal';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { AdminNoteField } from './AdminNoteField';
import { findProductByBarcode, playScanBeep } from '../lib/barcodeLookup';
import { useUsbBarcodeScanner } from '../hooks/useUsbBarcodeScanner';

const CURTAIN_TYPES: CurtainType[] = ['Zasłony', 'Firany'];
const CURTAIN_STYLES: CurtainStyle[] = ['Kółka', 'Żabki', 'Szelki', 'Taśma', 'Tunel'];

interface MissingFieldsState {
  type?: boolean;
  style?: boolean;
  fabric?: boolean;
  readyMade?: boolean;
  szerokosc?: boolean;
  wysokosc?: boolean;
  obszycie?: boolean;
  obszycieGora?: boolean;
  kryza?: boolean;
  wysokoscTunelu?: boolean;
  szerokoscSzelki?: boolean;
  wysokoscSzelki?: boolean;
  kolka?: boolean;
  tasmaKolka?: boolean;
  tasmaMarszczaca?: boolean;
  nici?: boolean;
}

interface WorkspaceUndoSnapshot {
  type: CurtainType | null;
  style: CurtainStyle | null;
  form: CalculatorFormState;
  fabricQuery: string;
  readyMadeQuery: string;
  tasmaQuery: string;
  quoteItems: QuoteLineItem[];
  formulaResults: Record<string, number>;
  quoteWarnings: string[];
  editedCells: Record<string, boolean>;
  hasCalculated: boolean;
  calculatedSnapshot: {
    type: CurtainType;
    style: CurtainStyle;
    form: CalculatorFormState;
  } | null;
  activeOrderNumber?: string;
}

function parseNumericInput(raw: string): NumericFormInput {
  if (raw.trim() === '') return '';
  const n = Number(raw.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 ? n : '';
}

function serializeQuoteInput(
  t: CurtainType | null,
  s: CurtainStyle | null,
  f: CalculatorFormState
): string {
  const effectiveT: CurtainType | null =
    f.tryb === 'skracanie'
      ? f.selectedReadyMade
        ? f.selectedReadyMade.category === 'firanygotowe'
          ? 'Firany'
          : 'Zasłony'
        : (t ?? 'Zasłony')
      : t;
  return JSON.stringify({
    tr: f.tryb,
    ks: f.kierunekSkracania,
    t: effectiveT,
    s: f.tryb === 'skracanie' && f.kierunekSkracania === 'dol' ? null : s,
    sz: Number(f.szerokosc) || 0,
    wy: Number(f.wysokosc) || 0,
    ob: Number(f.obszycie) || 0,
    og: Number(f.obszycieGora) || 0,
    ss: Number(f.szerokoscSzelki) || 0,
    ws: Number(f.wysokoscSzelki) || 0,
    wt: Number(f.wysokoscTunelu) || 0,
    zw: f.zawieszenie,
    pk: f.pomiarKolka,
    kr: f.kryza.trim(),
    il: Math.max(1, Math.round(Number(f.iloscZamowienia) || 1)),
    fb: f.selectedFabric?.id ?? '',
    rm: f.selectedReadyMade?.id ?? '',
    kl: f.selectedKolka?.id ?? '',
    tk: f.selectedTasmaKolka?.id ?? '',
    tm: f.selectedTasmaMarszczaca?.id ?? '',
    nc: f.selectedNici.map((n) => `${n.referencja}:${n.qty}`),
  });
}

function createDefaultFormState(): CalculatorFormState {
  return {
    tryb: 'szycie',
    kierunekSkracania: 'dol',
    szerokosc: '',
    wysokosc: '',
    obszycie: '',
    obszycieGora: '',
    szerokoscSzelki: '',
    wysokoscSzelki: '',
    wysokoscTunelu: '',
    zawieszenie: 'gora',
    pomiarKolka: 'drazek',
    kryza: '',
    uwagiKrawcowej: '',
    iloscZamowienia: 1,
    selectedFabric: null,
    selectedReadyMade: null,
    selectedTasmaKolka: null,
    selectedKolka: null,
    selectedTasmaMarszczaca: null,
    selectedNici: [],
  };
}

interface CalculatorWorkspaceProps {
  store: StoreRecord;
  products: StoreProduct[];
  globalFormulas: CalculationFormula[];
  storeFormulas: CalculationFormula[];
  catalogLoading?: boolean;
  uid: string | null;
  isAdmin?: boolean;
  canSaveProjects: boolean;
  canManageProjects?: boolean;
  activeService?: TailoringServiceId;
  onSelectService?: (serviceId: TailoringServiceId) => void;
  onBackToMenu?: () => void;
  onRequestLogin: () => void;
  loadedProject: SavedProjectRecord | null;
  onClearLoadedProject: () => void;
  onAddToCart?: (item: CartProjectItem) => void;
}

export function CalculatorWorkspace({
  store,
  products,
  globalFormulas,
  storeFormulas,
  catalogLoading = false,
  uid,
  isAdmin = false,
  canSaveProjects,
  canManageProjects = false,
  activeService = 'szycie_zaslon',
  onSelectService,
  onBackToMenu,
  onRequestLogin,
  loadedProject,
  onClearLoadedProject,
  onAddToCart,
}: CalculatorWorkspaceProps) {
  const activeServiceDef = getTailoringService(activeService);
  const activeCalcMode = activeServiceDef.calculatorMode ?? 'szycie';
  const [type, setType] = useState<CurtainType | null>(null);
  const [style, setStyle] = useState<CurtainStyle | null>(null);
  const [form, setForm] = useState<CalculatorFormState>(() => ({
    ...createDefaultFormState(),
    tryb: activeCalcMode,
  }));
  const [formHint, setFormHint] = useState<string | null>(null);
  const [missingFields, setMissingFields] = useState<MissingFieldsState>({});

  // Autocomplete search states + keyboard highlight index
  const [fabricQuery, setFabricQuery] = useState('');
  const [fabricOpen, setFabricOpen] = useState(false);
  const [fabricHighlightIdx, setFabricHighlightIdx] = useState(0);
  const [readyMadeQuery, setReadyMadeQuery] = useState('');
  const [readyMadeOpen, setReadyMadeOpen] = useState(false);
  const [readyMadeHighlightIdx, setReadyMadeHighlightIdx] = useState(0);
  const [tasmaQuery, setTasmaQuery] = useState('');
  const [tasmaOpen, setTasmaOpen] = useState(false);
  const [tasmaHighlightIdx, setTasmaHighlightIdx] = useState(0);
  const [threadSearch, setThreadSearch] = useState('');
  const [threadModalOpen, setThreadModalOpen] = useState(false);

  // Editable quote rows state
  const [quoteItems, setQuoteItems] = useState<QuoteLineItem[]>([]);
  const [editedCells, setEditedCells] = useState<Record<string, boolean>>({});
  const [quoteWarnings, setQuoteWarnings] = useState<string[]>([]);
  const [formulaResults, setFormulaResults] = useState<Record<string, number>>({});
  const [hasCalculated, setHasCalculated] = useState(false);
  const [calculatedSnapshot, setCalculatedSnapshot] = useState<{
    type: CurtainType;
    style: CurtainStyle;
    form: CalculatorFormState;
  } | null>(null);

  // Export & undo states
  const [exportingPdf, setExportingPdf] = useState(false);
  const [addingToCart, setAddingToCart] = useState(false);
  const [cartAddedBanner, setCartAddedBanner] = useState<string | null>(null);
  const [undoSnapshot, setUndoSnapshot] = useState<WorkspaceUndoSnapshot | null>(null);

  // Save project modal state
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [orderNumber, setOrderNumber] = useState('');
  const [customerLabel, setCustomerLabel] = useState('');
  const [pickupDate, setPickupDate] = useState('');
  const [shareDone, setShareDone] = useState<'shared' | 'copied' | null>(null);
  const [savingProject, setSavingProject] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [activeOrderNumber, setActiveOrderNumber] = useState<string | undefined>(undefined);
  const [duplicateMatches, setDuplicateMatches] = useState<{
    orderNumber: string;
    projects: SavedProjectRecord[];
    dateLabel: string;
  } | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanNotice, setScanNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  const svgRef = useRef<SVGSVGElement | null>(null);
  const gatheredSvgRef = useRef<SVGSVGElement | null>(null);
  const quoteSectionRef = useRef<HTMLElement | null>(null);
  const szerokoscInputRef = useRef<HTMLInputElement | null>(null);
  const wysokoscInputRef = useRef<HTMLInputElement | null>(null);

  // Catalog buckets
  const fabrics = useMemo(
    () =>
      products
        .filter((p) => {
          if (type === 'Firany') return p.category === 'firany';
          if (type === 'Zasłony') return p.category === 'zaslony';
          return p.category === 'zaslony' || p.category === 'firany';
        })
        .sort((a, b) => (a.opis || a.referencja).localeCompare(b.opis || b.referencja, 'pl')),
    [products, type]
  );

  // Ready-made catalog: prefer store's Firestore entries, fall back to bundled CSV catalog if store hasn't loaded a category yet
  const readyMadeAll = useMemo<StoreProduct[]>(() => {
    const storeZaslony = products.filter((p) => p.category === 'zaslonygotowe');
    const storeFirany = products.filter((p) => p.category === 'firanygotowe');

    const fallbackZaslony: StoreProduct[] =
      storeZaslony.length > 0
        ? storeZaslony
        : SEED_READY_MADE_PRODUCTS.filter((p) => p.category === 'zaslonygotowe').map((p) => ({
            ...p,
            storeId: store.id,
            updatedBy: 'seed',
          }));

    const fallbackFirany: StoreProduct[] =
      storeFirany.length > 0
        ? storeFirany
        : SEED_READY_MADE_PRODUCTS.filter((p) => p.category === 'firanygotowe').map((p) => ({
            ...p,
            storeId: store.id,
            updatedBy: 'seed',
          }));

    return [...fallbackZaslony, ...fallbackFirany];
  }, [products, store.id]);

  const readyMadeList = useMemo(
    () =>
      [...readyMadeAll].sort((a, b) =>
        (a.opis || a.referencja).localeCompare(b.opis || b.referencja, 'pl')
      ),
    [readyMadeAll]
  );

  const kolkaList = useMemo(
    () => products.filter((p) => p.category === 'kolkadozaslon'),
    [products]
  );

  const tasmyKolkaList = useMemo(
    () => products.filter((p) => p.category === 'tasmykolka'),
    [products]
  );

  const tasmyMarszczaceList = useMemo(
    () => products.filter((p) => p.category === 'tasmymarszczace'),
    [products]
  );

  const niciList = useMemo(
    () => products.filter((p) => p.category === 'nici'),
    [products]
  );

  // Auto-dismiss undo banner after 6 seconds
  useEffect(() => {
    if (!undoSnapshot) return;
    const timer = window.setTimeout(() => setUndoSnapshot(null), 6000);
    return () => window.clearTimeout(timer);
  }, [undoSnapshot]);

  // Auto-dismiss barcode scan toast after 4.5 seconds
  useEffect(() => {
    if (!scanNotice) return;
    const timer = window.setTimeout(() => setScanNotice(null), 4500);
    return () => window.clearTimeout(timer);
  }, [scanNotice]);

  const activeModeRef = useRef(activeCalcMode);
  useEffect(() => {
    activeModeRef.current = activeCalcMode;
  }, [activeCalcMode]);

  // Sync form mode whenever the user switches service in the navigation menu
  useEffect(() => {
    const targetMode = activeCalcMode;
    setForm((prev) => (prev.tryb === targetMode ? prev : { ...prev, tryb: targetMode }));
    setMissingFields((prev) => ({ ...prev, type: false, style: false }));
    setFormHint(null);
  }, [activeCalcMode]);

  // Reset form and modals completely ONLY when switching stores
  useEffect(() => {
    setType(null);
    setStyle(null);
    setForm({ ...createDefaultFormState(), tryb: activeModeRef.current });
    setFabricQuery('');
    setReadyMadeQuery('');
    setTasmaQuery('');
    setQuoteItems([]);
    setFormulaResults({});
    setQuoteWarnings([]);
    setEditedCells({});
    setHasCalculated(false);
    setCalculatedSnapshot(null);
    setActiveOrderNumber(undefined);
    setFormHint(null);
    setMissingFields({});
    setUndoSnapshot(null);
    setSaveModalOpen(false);
    setThreadModalOpen(false);
    setOrderNumber('');
    setSaveFeedback(null);
    setDuplicateMatches(null);
  }, [store.id]);

  // Load saved project back into calculator when user picks one
  useEffect(() => {
    if (!loadedProject) return;
    if (loadedProject.storeId && loadedProject.storeId !== store.id) {
      onClearLoadedProject();
      return;
    }
    setType(loadedProject.type);
    setStyle(loadedProject.style);
    setActiveOrderNumber(loadedProject.orderNumber);
    setFormHint(null);
    setMissingFields({});
    setUndoSnapshot(null);
    const fd = loadedProject.formData || {};
    const nextForm: CalculatorFormState = {
      tryb: fd.tryb === 'skracanie' ? 'skracanie' : 'szycie',
      kierunekSkracania: fd.kierunekSkracania === 'gora' ? 'gora' : 'dol',
      szerokosc: Number(fd.szerokosc) || '',
      wysokosc: Number(fd.wysokosc) || '',
      obszycie: fd.obszycie !== undefined && fd.obszycie !== '' ? Number(fd.obszycie) : '',
      obszycieGora: fd.obszycieGora !== undefined && fd.obszycieGora !== '' ? Number(fd.obszycieGora) : '',
      szerokoscSzelki: fd.szerokoscSzelki !== undefined && fd.szerokoscSzelki !== '' ? Number(fd.szerokoscSzelki) : '',
      wysokoscSzelki: fd.wysokoscSzelki !== undefined && fd.wysokoscSzelki !== '' ? Number(fd.wysokoscSzelki) : '',
      wysokoscTunelu: fd.wysokoscTunelu !== undefined && fd.wysokoscTunelu !== '' ? Number(fd.wysokoscTunelu) : '',
      zawieszenie: fd.zawieszenie === 'dol' ? 'dol' : 'gora',
      pomiarKolka: fd.pomiarKolka === 'drazek' ? 'drazek' : 'gora',
      kryza: String(fd.kryza ?? ''),
      uwagiKrawcowej: clampString(fd.uwagiKrawcowej, BLUEPRINT_LIMITS.UWAGI_MAX),
      iloscZamowienia: Number(fd.iloscZamowienia) > 0 ? Number(fd.iloscZamowienia) : 1,
      selectedFabric:
        products.find((p) => (p.category === 'zaslony' || p.category === 'firany') && p.referencja === String(fd.fabricRef || '')) ||
        products.find((p) => p.referencja === String(fd.fabricRef || '')) ||
        null,
      selectedReadyMade:
        readyMadeAll.find((p) => p.referencja === String(fd.readyMadeRef || '')) || null,
      selectedKolka:
        products.find((p) => p.category === 'kolkadozaslon' && p.referencja === String(fd.kolkaRef || '')) || null,
      selectedTasmaKolka:
        products.find((p) => p.category === 'tasmykolka' && p.referencja === String(fd.tasmaKolkaRef || '')) || null,
      selectedTasmaMarszczaca:
        products.find((p) => p.category === 'tasmymarszczace' && p.referencja === String(fd.tasmaMarszczacaRef || '')) || null,
      selectedNici: Array.isArray(fd.selectedNici) ? (fd.selectedNici as SelectedThreadItem[]) : [],
    };
    setForm(nextForm);
    onSelectService?.(serviceIdFromMode(nextForm.tryb));
    setFabricQuery(nextForm.selectedFabric ? `${nextForm.selectedFabric.referencja} — ${nextForm.selectedFabric.opis || ''}` : '');
    setReadyMadeQuery(
      nextForm.selectedReadyMade
        ? `${nextForm.selectedReadyMade.referencja} — ${nextForm.selectedReadyMade.opis || ''}`
        : ''
    );
    setTasmaQuery(
      nextForm.selectedTasmaMarszczaca
        ? `${nextForm.selectedTasmaMarszczaca.referencja} — ${nextForm.selectedTasmaMarszczaca.opis || ''} (1:${nextForm.selectedTasmaMarszczaca.marszczenie || 2})`
        : ''
    );

    // Recompute formulaResults for accurate SVG counts while preserving exact saved line items
    const previewCalc = calculateSewingQuote({
      type: loadedProject.type,
      style: loadedProject.style,
      form: nextForm,
      products,
      globalFormulas,
      storeFormulas,
    });
    setFormulaResults(previewCalc.formulaResults);

    // Restore exact saved line items (preserving ring packs & row types accurately)
    setQuoteItems(
      loadedProject.lineItems.map((li, idx) => restoreSavedLineItem(li, idx, 'loaded', true))
    );
    setHasCalculated(true);
    setCalculatedSnapshot({
      type: loadedProject.type,
      style: loadedProject.style,
      form: nextForm,
    });
    setEditedCells({});
    onClearLoadedProject();
  }, [
    loadedProject,
    store.id,
    products,
    readyMadeAll,
    globalFormulas,
    storeFormulas,
    onClearLoadedProject,
    onSelectService,
  ]);

  // Filtered & relevance-ranked autocompletes (minimum 3 characters before showing results)
  const filteredFabrics = useMemo(
    () =>
      filterAndRankProducts(fabrics, fabricQuery, {
        limit: 20,
        minQueryLength: MIN_SEARCH_QUERY_LENGTH,
      }),
    [fabrics, fabricQuery]
  );

  const filteredReadyMade = useMemo(
    () =>
      filterAndRankProducts(readyMadeList, readyMadeQuery, {
        limit: 25,
        minQueryLength: MIN_SEARCH_QUERY_LENGTH,
      }),
    [readyMadeList, readyMadeQuery]
  );

  const filteredTasmy = useMemo(
    () =>
      filterAndRankProducts(tasmyMarszczaceList, tasmaQuery, {
        limit: 20,
        minQueryLength: MIN_SEARCH_QUERY_LENGTH,
      }),
    [tasmyMarszczaceList, tasmaQuery]
  );

  const filteredNici = useMemo(
    () =>
      filterAndRankProducts(niciList, threadSearch, {
        minQueryLength: MIN_SEARCH_QUERY_LENGTH,
      }),
    [niciList, threadSearch]
  );

  useEffect(() => {
    setFabricHighlightIdx(0);
  }, [fabricQuery, type]);

  useEffect(() => {
    setReadyMadeHighlightIdx(0);
  }, [readyMadeQuery, type]);

  useEffect(() => {
    setTasmaHighlightIdx(0);
  }, [tasmaQuery]);

  const isQuoteStale = useMemo(() => {
    if (!hasCalculated || !calculatedSnapshot) return false;
    return (
      serializeQuoteInput(type, style, form) !==
      serializeQuoteInput(
        calculatedSnapshot.type,
        calculatedSnapshot.style,
        calculatedSnapshot.form
      )
    );
  }, [hasCalculated, calculatedSnapshot, type, style, form]);

  const hasManualEdits = Object.keys(editedCells).length > 0;

  const isShortening = form.tryb === 'skracanie';
  const isShorteningBottom = isShortening && form.kierunekSkracania === 'dol';
  const isShorteningTop = isShortening && form.kierunekSkracania === 'gora';

  const liveShorteningTier = useMemo(() => {
    if (!isShortening || Number(form.szerokosc) <= 0) return null;
    return resolveShorteningTier(Number(form.szerokosc), products);
  }, [isShortening, form.szerokosc, products]);

  const liveBoltWarning = useMemo(
    () => checkFabricBoltLimits({ type, style, form }),
    [type, style, form]
  );

  const calculatedBoltWarning = useMemo(() => {
    if (!hasCalculated || !calculatedSnapshot) return null;
    return checkFabricBoltLimits({
      type: calculatedSnapshot.type,
      style: calculatedSnapshot.style,
      form: calculatedSnapshot.form,
    });
  }, [hasCalculated, calculatedSnapshot]);

  const selectedReadyMadeDims = useMemo(
    () => parseReadyMadeDimensions(form.selectedReadyMade),
    [form.selectedReadyMade]
  );

  const selectFabricProduct = (p: StoreProduct) => {
    const resolvedType: CurtainType = p.category === 'firany' ? 'Firany' : 'Zasłony';
    if (!type) {
      setType(resolvedType);
      setMissingFields((prev) => ({ ...prev, type: false }));
    }
    setForm((prev) => ({
      ...prev,
      selectedFabric: p,
    }));
    setFabricQuery(`${p.referencja} — ${p.opis || ''}`);
    setFabricOpen(false);
    setMissingFields((prev) => ({ ...prev, fabric: false }));
  };

  const selectReadyMadeProduct = (p: StoreProduct) => {
    const resolvedType: CurtainType = p.category === 'firanygotowe' ? 'Firany' : 'Zasłony';
    setType(resolvedType);
    setMissingFields((prev) => ({ ...prev, type: false, readyMade: false }));
    const dims = parseReadyMadeDimensions(p);
    setForm((prev) => ({
      ...prev,
      selectedReadyMade: p,
      szerokosc: dims.widthCm ?? prev.szerokosc,
    }));
    if (dims.widthCm) {
      setMissingFields((prev) => ({ ...prev, szerokosc: false }));
    }
    setReadyMadeQuery(`${p.referencja} — ${p.opis || ''}`);
    setReadyMadeOpen(false);
  };

  const selectTasmaProduct = (t: StoreProduct) => {
    setForm((p) => ({ ...p, selectedTasmaMarszczaca: t }));
    setTasmaQuery(`${t.referencja} — ${t.opis || ''} (1:${t.marszczenie || 2})`);
    setTasmaOpen(false);
    setMissingFields((prev) => ({ ...prev, tasmaMarszczaca: false }));
  };

  const runCalculation = (
    calcType: CurtainType,
    calcStyle: CurtainStyle,
    calcForm: CalculatorFormState,
    shouldScrollMobile = false
  ) => {
    const res = calculateSewingQuote({
      type: calcType,
      style: calcStyle,
      form: calcForm,
      products,
      globalFormulas,
      storeFormulas,
    });
    setQuoteItems(res.items);
    setFormulaResults(res.formulaResults);
    setQuoteWarnings(res.warnings);
    setEditedCells({});
    setHasCalculated(true);
    setCalculatedSnapshot({
      type: calcType,
      style: calcStyle,
      form: calcForm,
    });
    setFormHint(null);
    setMissingFields({});

    if (shouldScrollMobile && typeof window !== 'undefined' && window.innerWidth < 1024) {
      window.requestAnimationFrame(() => {
        quoteSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const handleCalculate = () => {
    const nextMissing: MissingFieldsState = {};
    const missingLabels: string[] = [];

    if (!isShortening && !type) {
      nextMissing.type = true;
      missingLabels.push('rodzaj dekoracji');
    }
    if (!isShortening && !form.selectedFabric) {
      nextMissing.fabric = true;
      missingLabels.push(type === 'Firany' ? 'firana z katalogu' : 'tkanina z katalogu');
    }
    if (isShortening && !form.selectedReadyMade) {
      nextMissing.readyMade = true;
      missingLabels.push('gotowiec z katalogu');
    }
    if (!isShorteningBottom && !style) {
      nextMissing.style = true;
      missingLabels.push(isShorteningTop ? 'nowe zawieszenie u góry' : 'styl zawieszenia');
    }
    if (Number(form.szerokosc) <= 0) {
      nextMissing.szerokosc = true;
      missingLabels.push(isShortening ? 'szerokość gotowca' : 'szerokość');
    }
    if (Number(form.wysokosc) <= 0) {
      nextMissing.wysokosc = true;
      missingLabels.push(isShortening ? 'wysokość docelowa' : 'wysokość');
    }
    if (usesBottomHemField(type, style, form.tryb) && form.obszycie === '') {
      nextMissing.obszycie = true;
      missingLabels.push('obszycie dolne');
    }
    if (!isShorteningBottom && style === 'Taśma' && form.zawieszenie === 'dol') {
      const kryzaTrimmed = String(form.kryza ?? '').trim();
      const kryzaNum = Number(kryzaTrimmed.replace(',', '.'));
      if (kryzaTrimmed === '' || !Number.isFinite(kryzaNum) || kryzaNum < 0) {
        nextMissing.kryza = true;
        missingLabels.push('kryza');
      }
    }
    if (!isShorteningBottom && style === 'Żabki' && form.obszycieGora === '') {
      nextMissing.obszycieGora = true;
      missingLabels.push('obszycie górne');
    }
    if (!isShorteningBottom && style === 'Tunel' && Number(form.wysokoscTunelu) <= 0) {
      nextMissing.wysokoscTunelu = true;
      missingLabels.push('wysokość tunelu');
    }
    if (!isShorteningBottom && style === 'Szelki') {
      if (Number(form.szerokoscSzelki) <= 0) {
        nextMissing.szerokoscSzelki = true;
        missingLabels.push('szerokość szelki');
      }
      if (Number(form.wysokoscSzelki) <= 0) {
        nextMissing.wysokoscSzelki = true;
        missingLabels.push('wysokość szelki');
      }
    }
    if (!isShorteningBottom && style === 'Kółka') {
      if (!form.selectedKolka) {
        nextMissing.kolka = true;
        missingLabels.push('kółka do zasłon');
      }
      if (!form.selectedTasmaKolka) {
        nextMissing.tasmaKolka = true;
        missingLabels.push('taśma do kółek');
      }
    }
    if (!isShorteningBottom && style === 'Taśma' && !form.selectedTasmaMarszczaca) {
      nextMissing.tasmaMarszczaca = true;
      missingLabels.push('taśma marszcząca');
    }
    if (form.selectedNici.length === 0) {
      nextMissing.nici = true;
      missingLabels.push('nici');
    }

    const effectiveType: CurtainType | null = isShortening
      ? form.selectedReadyMade
        ? form.selectedReadyMade.category === 'firanygotowe'
          ? 'Firany'
          : 'Zasłony'
        : (type ?? 'Zasłony')
      : type;
    const effectiveStyle: CurtainStyle | null = isShorteningBottom ? (style ?? 'Żabki') : style;

    if (missingLabels.length > 0 || !effectiveType || !effectiveStyle) {
      setMissingFields(nextMissing);
      setFormHint(`Uzupełnij wymagane pola: ${missingLabels.join(', ')}.`);
      if (nextMissing.fabric) {
        document.getElementById('calc-fabric-search')?.focus();
      } else if (nextMissing.readyMade) {
        document.getElementById('calc-readymade-search')?.focus();
      } else if (nextMissing.szerokosc) {
        szerokoscInputRef.current?.focus();
      } else if (nextMissing.wysokosc) {
        wysokoscInputRef.current?.focus();
      } else if (nextMissing.obszycie) {
        document.getElementById('calc-obszycie')?.focus();
      } else if (nextMissing.kryza) {
        document.getElementById('calc-kryza')?.focus();
      } else if (nextMissing.obszycieGora) {
        document.getElementById('calc-obszycie-gora')?.focus();
      } else if (nextMissing.wysokoscTunelu) {
        document.getElementById('calc-tunel')?.focus();
      } else if (nextMissing.szerokoscSzelki) {
        document.getElementById('calc-szer-szelki')?.focus();
      } else if (nextMissing.wysokoscSzelki) {
        document.getElementById('calc-wys-szelki')?.focus();
      } else if (nextMissing.tasmaMarszczaca) {
        document.getElementById('calc-tasma-marsz')?.focus();
      }
      return;
    }

    setSaveFeedback(null);
    setUndoSnapshot(null);
    runCalculation(effectiveType, effectiveStyle, form, true);
  };

  const handleRestoreCalculated = () => {
    if (!calculatedSnapshot) return;
    runCalculation(calculatedSnapshot.type, calculatedSnapshot.style, calculatedSnapshot.form, false);
  };

  const totalAmount = useMemo(
    () => roundCurrency(quoteItems.reduce((sum, item) => sum + item.suma, 0)),
    [quoteItems]
  );

  const currentOrderQty = Math.max(1, Math.min(50, Math.round(Number(form.iloscZamowienia) || 1)));

  const adjustOrderQuantity = (delta: number, syncSummary = false) => {
    const base = Math.max(1, Math.min(50, Math.round(Number(form.iloscZamowienia) || 1)));
    const next = Math.max(1, Math.min(50, base + delta));
    const nextForm = { ...form, iloscZamowienia: next };
    setForm(nextForm);
    if (syncSummary && hasCalculated && calculatedSnapshot) {
      runCalculation(
        calculatedSnapshot.type,
        calculatedSnapshot.style,
        {
          ...calculatedSnapshot.form,
          iloscZamowienia: next,
        },
        false
      );
    }
  };

  const handleOrderQuantityInput = (raw: string, syncSummary = false) => {
    if (raw.trim() === '') {
      setForm((p) => ({ ...p, iloscZamowienia: '' }));
      return;
    }
    const parsed = Math.round(Number(raw));
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.max(1, Math.min(50, parsed));
    setForm((p) => ({ ...p, iloscZamowienia: clamped }));
    if (syncSummary && hasCalculated && calculatedSnapshot) {
      runCalculation(
        calculatedSnapshot.type,
        calculatedSnapshot.style,
        {
          ...calculatedSnapshot.form,
          iloscZamowienia: clamped,
        },
        false
      );
    }
  };

  const handleOrderQuantityBlur = (syncSummary = false) => {
    const num = Math.round(Number(form.iloscZamowienia));
    const normalized = !Number.isFinite(num) || num < 1 ? 1 : Math.min(50, num);
    if (form.iloscZamowienia !== normalized) {
      setForm((p) => ({ ...p, iloscZamowienia: normalized }));
    }
    if (syncSummary && hasCalculated && calculatedSnapshot) {
      runCalculation(
        calculatedSnapshot.type,
        calculatedSnapshot.style,
        {
          ...calculatedSnapshot.form,
          iloscZamowienia: normalized,
        },
        false
      );
    }
  };

  const handleRowCellChange = (
    itemId: string,
    field: 'cena' | 'ilosc',
    rawValue: string
  ) => {
    const parsed = parseFloat(rawValue.replace(',', '.'));
    setQuoteItems((prev) =>
      prev.map((item) => {
        if (item.id !== itemId) return item;
        const nextPrice = field === 'cena' ? (Number.isFinite(parsed) ? parsed : 0) : item.cenaJednostkowa;
        const nextQty = field === 'ilosc' ? (Number.isFinite(parsed) ? parsed : 0) : item.ilosc;
        return recalculateLineItem(item, nextPrice, nextQty);
      })
    );
    setEditedCells((prev) => ({ ...prev, [`${itemId}_${field}`]: true }));
  };

  const handleAddThread = (prod: StoreProduct) => {
    setMissingFields((prev) => ({ ...prev, nici: false }));
    setForm((prev) => {
      const existing = prev.selectedNici.find((t) => t.referencja === prod.referencja);
      if (existing) {
        return {
          ...prev,
          selectedNici: prev.selectedNici.map((t) =>
            t.referencja === prod.referencja ? { ...t, qty: Math.min(20, t.qty + 1) } : t
          ),
        };
      }
      return {
        ...prev,
        selectedNici: [
          ...prev.selectedNici,
          {
            id: prod.id,
            referencja: prod.referencja,
            ean: prod.ean,
            opis: prod.opis || `Nici ${prod.kolor || ''}`,
            kolor: prod.kolor,
            cena: prod.cena,
            qty: 1,
          },
        ],
      };
    });
  };

  const handleUpdateThreadQty = (ref: string, nextQty: number) => {
    if (nextQty <= 0) {
      handleRemoveThread(ref);
      return;
    }
    const clamped = Math.min(20, Math.round(nextQty));
    setForm((prev) => ({
      ...prev,
      selectedNici: prev.selectedNici.map((t) =>
        t.referencja === ref ? { ...t, qty: clamped } : t
      ),
    }));
  };

  const handleRemoveThread = (ref: string) => {
    setForm((prev) => ({
      ...prev,
      selectedNici: prev.selectedNici.filter((t) => t.referencja !== ref),
    }));
  };

  const handleBarcodeScan = (rawCode: string, source: 'camera' | 'usb') => {
    // Combine store products with fallback ready-made seed products (deduplicated by id)
    const seenIds = new Set(products.map((p) => p.id));
    const lookupPool = [
      ...products,
      ...readyMadeAll.filter((p) => !seenIds.has(p.id)),
    ];
    const match = findProductByBarcode(lookupPool, rawCode);

    if (!match) {
      if (source === 'usb') playScanBeep('error');
      setScannerOpen(false);
      setScanNotice({
        kind: 'error',
        text: `Nie znaleziono kodu „${rawCode}” w katalogu sklepu ${store.numer}.`,
      });
      return;
    }

    const { product } = match;
    if (source === 'usb') playScanBeep('success');
    setScannerOpen(false);

    if (product.category === 'zaslony' || product.category === 'firany') {
      const resolvedType: CurtainType = product.category === 'firany' ? 'Firany' : 'Zasłony';
      if (form.tryb !== 'szycie') {
        onSelectService?.('szycie_zaslon');
      }
      setType(resolvedType);
      setMissingFields((prev) => ({ ...prev, type: false, fabric: false }));
      setForm((prev) => ({
        ...prev,
        tryb: 'szycie',
        selectedFabric: product,
      }));
      setFabricQuery(`${product.referencja} — ${product.opis || ''}`);
      setFabricOpen(false);
      setScanNotice({
        kind: 'success',
        text: `Zeskanowano tkaninę (${resolvedType}): ${product.referencja} — ${product.opis || ''}`,
      });
      return;
    }

    if (product.category === 'zaslonygotowe' || product.category === 'firanygotowe') {
      const resolvedType: CurtainType = product.category === 'firanygotowe' ? 'Firany' : 'Zasłony';
      const dims = parseReadyMadeDimensions(product);
      if (form.tryb !== 'skracanie') {
        onSelectService?.('skracanie_gotowca');
      }
      setType(resolvedType);
      setMissingFields((prev) => ({ ...prev, type: false, readyMade: false, szerokosc: dims.widthCm ? false : prev.szerokosc }));
      setForm((prev) => ({
        ...prev,
        tryb: 'skracanie',
        selectedReadyMade: product,
        szerokosc: dims.widthCm ?? prev.szerokosc,
      }));
      setReadyMadeQuery(`${product.referencja} — ${product.opis || ''}`);
      setReadyMadeOpen(false);
      setScanNotice({
        kind: 'success',
        text: `Zeskanowano gotowiec: ${product.referencja} — ${product.opis || ''}`,
      });
      return;
    }

    if (product.category === 'kolkadozaslon') {
      if (!style) {
        setStyle('Kółka');
        setMissingFields((prev) => ({ ...prev, style: false }));
      }
      setForm((prev) => ({ ...prev, selectedKolka: product }));
      setScanNotice({
        kind: 'success',
        text: `Zeskanowano kółka: ${product.referencja} (${getKolkaColorLabel(product)})`,
      });
      return;
    }

    if (product.category === 'tasmykolka') {
      if (!style) {
        setStyle('Kółka');
        setMissingFields((prev) => ({ ...prev, style: false }));
      }
      setForm((prev) => ({ ...prev, selectedTasmaKolka: product }));
      setScanNotice({
        kind: 'success',
        text: `Zeskanowano taśmę do kółek: ${product.referencja} (${getTasmaKolkaShortLabel(product)})`,
      });
      return;
    }

    if (product.category === 'tasmymarszczace') {
      if (!style) {
        setStyle('Taśma');
        setMissingFields((prev) => ({ ...prev, style: false }));
      }
      selectTasmaProduct(product);
      setScanNotice({
        kind: 'success',
        text: `Zeskanowano taśmę marszczącą: ${product.referencja} — ${product.opis || ''}`,
      });
      return;
    }

    if (product.category === 'nici') {
      handleAddThread(product);
      setScanNotice({
        kind: 'success',
        text: `Dodano nici z kodu: ${product.referencja} — ${product.opis || product.kolor || ''}`,
      });
      return;
    }

    setScanNotice({
      kind: 'error',
      text: `Kod ${product.referencja} dotyczy pozycji cennika usług (${product.nazwa || product.opis || 'usługa'}).`,
    });
  };

  useUsbBarcodeScanner({
    enabled: !saveModalOpen && !scannerOpen,
    onScan: (code) => handleBarcodeScan(code, 'usb'),
  });

  // Keyboard shortcut: Ctrl+Enter / Cmd+Enter submits the calculator form quickly on desktop counters
  useEffect(() => {
    const onShortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !saveModalOpen && !scannerOpen) {
        const formEl = document.getElementById('calculator-main-form') as HTMLFormElement | null;
        if (formEl) {
          e.preventDefault();
          formEl.requestSubmit();
        }
      }
    };
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, [saveModalOpen, scannerOpen]);

  const handleReset = () => {
    const hasAnythingToUndo = Boolean(
      type ||
        style ||
        hasCalculated ||
        form.tryb === 'skracanie' ||
        form.szerokosc !== '' ||
        form.wysokosc !== '' ||
        form.selectedFabric ||
        form.selectedReadyMade ||
        form.selectedNici.length > 0 ||
        form.uwagiKrawcowej.trim() !== ''
    );

    if (hasAnythingToUndo) {
      setUndoSnapshot({
        type,
        style,
        form,
        fabricQuery,
        readyMadeQuery,
        tasmaQuery,
        quoteItems,
        formulaResults,
        quoteWarnings,
        editedCells,
        hasCalculated,
        calculatedSnapshot,
        activeOrderNumber,
      });
    }

    setType(null);
    setStyle(null);
    setForm({ ...createDefaultFormState(), tryb: activeCalcMode });
    setFabricQuery('');
    setReadyMadeQuery('');
    setTasmaQuery('');
    setQuoteItems([]);
    setFormulaResults({});
    setQuoteWarnings([]);
    setEditedCells({});
    setHasCalculated(false);
    setCalculatedSnapshot(null);
    setActiveOrderNumber(undefined);
    setSaveFeedback(null);
    setFormHint(null);
    setMissingFields({});
  };

  const handleUndoReset = () => {
    if (!undoSnapshot) return;
    setType(undoSnapshot.type);
    setStyle(undoSnapshot.style);
    setForm(undoSnapshot.form);
    onSelectService?.(serviceIdFromMode(undoSnapshot.form.tryb));
    setFabricQuery(undoSnapshot.fabricQuery);
    setReadyMadeQuery(undoSnapshot.readyMadeQuery);
    setTasmaQuery(undoSnapshot.tasmaQuery);
    setQuoteItems(undoSnapshot.quoteItems);
    setFormulaResults(undoSnapshot.formulaResults);
    setQuoteWarnings(undoSnapshot.quoteWarnings);
    setEditedCells(undoSnapshot.editedCells);
    setHasCalculated(undoSnapshot.hasCalculated);
    setCalculatedSnapshot(undoSnapshot.calculatedSnapshot);
    setActiveOrderNumber(undoSnapshot.activeOrderNumber);
    setUndoSnapshot(null);
  };

  const buildDimensionsSummary = (): string => {
    const snapForm = calculatedSnapshot?.form ?? form;
    const snapType = calculatedSnapshot?.type ?? type;
    const snapStyle = calculatedSnapshot?.style ?? style;
    const snapIsShortening = snapForm.tryb === 'skracanie';
    const snapIsShorteningBottom = snapIsShortening && snapForm.kierunekSkracania === 'dol';
    const qty = Math.max(1, Math.round(Number(snapForm.iloscZamowienia) || 1));
    const parts: string[] = [];

    if (snapIsShortening) {
      parts.push(
        `Skracanie gotowca: ${snapForm.kierunekSkracania === 'gora' ? 'od góry (nowe zawieszenie)' : 'od dołu'}`
      );
    }

    const snapFlatWidth = Number(snapForm.szerokosc) || 0;
    const isSnapDual = isDualPrintCurtainConfig(snapType, snapStyle, snapForm.tryb);
    const snapGathered = isSnapDual ? getEyeletGatheredRangeCm(snapFlatWidth) : null;
    const snapTapeRatio = Number(snapForm.selectedTasmaMarszczaca?.marszczenie) || 2;
    const snapTapeGatheredCm =
      isSnapDual && snapStyle === 'Taśma'
        ? getTapeGatheredWidthCm(snapFlatWidth, snapTapeRatio)
        : 0;
    parts.push(
      isSnapDual && snapStyle === 'Taśma' && snapTapeGatheredCm > 0
        ? `Szerokość (na płasko): ${snapFlatWidth} cm (po zmarszczeniu ok. ${snapTapeGatheredCm} cm)`
        : isSnapDual && snapGathered
          ? `Szerokość (na płasko): ${snapFlatWidth} cm (po zmarszczeniu ok. ${snapGathered.minCm}–${snapGathered.maxCm} cm)`
          : `Szerokość: ${snapFlatWidth} cm`,
      `${snapIsShortening ? 'Wysokość docelowa' : 'Wysokość'}: ${Number(snapForm.wysokosc) || 0} cm`,
      `Ilość: ${qty} ${odmianaSztuka(qty)}`
    );

    if (usesBottomHemField(snapType, snapStyle, snapForm.tryb)) {
      if (Number(snapForm.obszycie) > 0) {
        parts.push(`Obszycie dolne: ${snapForm.obszycie} cm`);
      } else if (snapType === 'Firany') {
        parts.push('Dół: ołowianka (0 cm)');
      }
    }
    if (!snapIsShorteningBottom) {
      if (snapStyle === 'Żabki' && Number(snapForm.obszycieGora) > 0) parts.push(`Obszycie górne: ${snapForm.obszycieGora} cm`);
      if (snapStyle === 'Szelki') {
        parts.push(`Szelki: ${Number(snapForm.szerokoscSzelki) || 0}×${Number(snapForm.wysokoscSzelki) || 0} cm`);
        parts.push(`Zawieszenie: ${snapForm.zawieszenie === 'gora' ? 'od góry' : 'od dołu'}`);
      }
      if (snapStyle === 'Taśma') {
        parts.push(`Zawieszenie: ${snapForm.zawieszenie === 'gora' ? 'od góry' : 'od dołu'}`);
        if (snapForm.zawieszenie === 'dol' && snapForm.kryza) parts.push(`Kryza: ${snapForm.kryza} cm`);
      }
      if (snapStyle === 'Kółka') {
        parts.push(
          snapForm.pomiarKolka === 'drazek'
            ? 'Pomiar: od górnej krawędzi kółka'
            : snapType === 'Firany'
              ? 'Pomiar: od góry firany (całkowita wysokość)'
              : 'Pomiar: od góry zasłony (całkowita wysokość)'
        );
      }
      if (snapStyle === 'Tunel' && Number(snapForm.wysokoscTunelu) > 0) parts.push(`Tunel: ${snapForm.wysokoscTunelu} cm`);
    }
    return parts.join(' · ');
  };

  const handleExportPdf = async () => {
    const snapType = calculatedSnapshot?.type ?? type;
    const snapStyle = calculatedSnapshot?.style ?? style;
    const snapForm = calculatedSnapshot?.form ?? form;
    if (quoteItems.length === 0 || !snapType || !snapStyle || exportingPdf) return;
    setExportingPdf(true);
    try {
      const { exportQuoteToPdf } = await import('../lib/pdfExport');
      const notes = clampString(form.uwagiKrawcowej, BLUEPRINT_LIMITS.UWAGI_MAX);
      const isSnapDualPrintCurtain = isDualPrintCurtainConfig(snapType, snapStyle, snapForm.tryb);
      const snapGathered = isSnapDualPrintCurtain
        ? getEyeletGatheredRangeCm(Number(snapForm.szerokosc) || 0)
        : null;
      const snapTapeRatio = Number(snapForm.selectedTasmaMarszczaca?.marszczenie) || 2;
      const snapTapeGatheredCm =
        isSnapDualPrintCurtain && snapStyle === 'Taśma'
          ? getTapeGatheredWidthCm(Number(snapForm.szerokosc) || 0, snapTapeRatio)
          : 0;
      await exportQuoteToPdf({
        storeName: store.nazwa,
        storeNumer: store.numer,
        orderNumber: activeOrderNumber,
        type: snapType,
        style: snapStyle,
        mode: snapForm.tryb,
        shorteningSide: snapForm.kierunekSkracania,
        dimensionsSummary: buildDimensionsSummary(),
        seamstressNotes: notes || undefined,
        items: quoteItems,
        totalAmount,
        svgElement: svgRef.current,
        gatheredSvgElement: isSnapDualPrintCurtain ? gatheredSvgRef.current : null,
        flatCaption:
          isSnapDualPrintCurtain
            ? `WIZUALIZACJA DLA KRAWCOWEJ — NA PŁASKO (${Number(snapForm.szerokosc) || 0} cm)`
            : undefined,
        gatheredCaption:
          isSnapDualPrintCurtain && snapStyle === 'Taśma' && snapTapeGatheredCm > 0
            ? `WIZUALIZACJA DLA KLIENTA — PO ZMARSZCZENIU (OK. ${snapTapeGatheredCm} cm)`
            : isSnapDualPrintCurtain && snapGathered
              ? `WIZUALIZACJA DLA KLIENTA — PO ZMARSZCZENIU (OK. ${snapGathered.minCm}–${snapGathered.maxCm} cm)`
              : undefined,
      });
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePrintA4 = () => {
    document.body.classList.remove('printing-cart');
    window.print();
  };

  const handleAddToCart = async () => {
    if (!onAddToCart || quoteItems.length === 0 || addingToCart) return;
    const snapType = calculatedSnapshot?.type ?? type;
    const snapStyle = calculatedSnapshot?.style ?? style;
    const snapForm = calculatedSnapshot?.form ?? form;
    if (!snapType || !snapStyle) return;

    setAddingToCart(true);
    try {
      const { captureSvgSnapshot } = await import('../lib/pdfExport');
      const isSnapDualPrintCurtain = isDualPrintCurtainConfig(snapType, snapStyle, snapForm.tryb);
      const [snapshot, clientSnapshot] = await Promise.all([
        captureSvgSnapshot(svgRef.current),
        isSnapDualPrintCurtain && gatheredSvgRef.current
          ? captureSvgSnapshot(gatheredSvgRef.current)
          : Promise.resolve(null),
      ]);
      const notes = clampString(form.uwagiKrawcowej, BLUEPRINT_LIMITS.UWAGI_MAX);
      const isShort = snapForm.tryb === 'skracanie';
      const defaultLabel = isShort
        ? `${snapType} — skracanie (${snapForm.szerokosc || '—'}×${snapForm.wysokosc || '—'} cm)`
        : `${snapType} · ${snapStyle} (${snapForm.szerokosc || '—'}×${snapForm.wysokosc || '—'} cm)`;

      const editDraft: Record<string, unknown> = {
        tryb: snapForm.tryb,
        kierunekSkracania: snapForm.kierunekSkracania,
        szerokosc: Number(snapForm.szerokosc) || 0,
        wysokosc: Number(snapForm.wysokosc) || 0,
        obszycie: Number(snapForm.obszycie) || 0,
        obszycieGora: Number(snapForm.obszycieGora) || 0,
        szerokoscSzelki: Number(snapForm.szerokoscSzelki) || 0,
        wysokoscSzelki: Number(snapForm.wysokoscSzelki) || 0,
        wysokoscTunelu: Number(snapForm.wysokoscTunelu) || 0,
        zawieszenie: snapForm.zawieszenie,
        pomiarKolka: snapForm.pomiarKolka,
        kryza: snapForm.kryza,
        uwagiKrawcowej: notes,
        iloscZamowienia: Math.max(1, Math.round(Number(snapForm.iloscZamowienia) || 1)),
        fabricRef: snapForm.selectedFabric?.referencja || '',
        readyMadeRef: snapForm.selectedReadyMade?.referencja || '',
        kolkaRef: snapForm.selectedKolka?.referencja || '',
        tasmaKolkaRef: snapForm.selectedTasmaKolka?.referencja || '',
        tasmaMarszczacaRef: snapForm.selectedTasmaMarszczaca?.referencja || '',
        selectedNici: snapForm.selectedNici,
      };

      const newCartItem: CartProjectItem = {
        id: `cart_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        label: defaultLabel,
        kind: isShort ? 'skracanie' : 'szycie',
        type: snapType,
        style: snapStyle,
        shorteningSide: snapForm.kierunekSkracania,
        dimensionsSummary: buildDimensionsSummary(),
        quantity: Math.max(1, Math.round(Number(snapForm.iloscZamowienia) || 1)),
        seamstressNotes: notes || undefined,
        lineItems: quoteItems.map((li) => ({ ...li })),
        totalAmount,
        previewImageDataUrl: snapshot?.dataUrl ?? null,
        clientPreviewImageDataUrl: clientSnapshot?.dataUrl ?? null,
        previewAspectRatio: snapshot?.aspectRatio,
        editDraft,
        addedAt: Date.now(),
      };

      onAddToCart(newCartItem);
      setCartAddedBanner(`Dodano „${defaultLabel}” do koszyka klienta.`);
    } finally {
      setAddingToCart(false);
    }
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSaveProjects) {
      setSaveModalOpen(false);
      onRequestLogin();
      return;
    }
    const canModifyExisting = Boolean(canManageProjects && uid);
    const effectiveUid = canModifyExisting && uid ? uid : 'kiosk';
    const cleanNum = orderNumber.trim();
    if (!BLUEPRINT_LIMITS.ORDER_NUMBER_REGEX.test(cleanNum)) {
      setSaveFeedback({ kind: 'error', text: 'Numer zlecenia musi składać się dokładnie z 6 cyfr (np. 123456).' });
      return;
    }
    const snapType = calculatedSnapshot?.type ?? type;
    const snapStyle = calculatedSnapshot?.style ?? style;
    const snapForm = calculatedSnapshot?.form ?? form;
    if (quoteItems.length === 0 || !snapType || !snapStyle) {
      setSaveFeedback({ kind: 'error', text: 'Najpierw wpisz dane projektu i oblicz wycenę.' });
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

      await saveProjectToStore({
        storeId: store.id,
        storeName: `${store.numer} ${store.nazwa}`,
        orderNumber: cleanNum,
        type: snapType,
        style: snapStyle,
        formData: {
          tryb: snapForm.tryb,
          kierunekSkracania: snapForm.kierunekSkracania,
          szerokosc: Number(snapForm.szerokosc) || 0,
          wysokosc: Number(snapForm.wysokosc) || 0,
          obszycie: Number(snapForm.obszycie) || 0,
          obszycieGora: Number(snapForm.obszycieGora) || 0,
          szerokoscSzelki: Number(snapForm.szerokoscSzelki) || 0,
          wysokoscSzelki: Number(snapForm.wysokoscSzelki) || 0,
          wysokoscTunelu: Number(snapForm.wysokoscTunelu) || 0,
          zawieszenie: snapForm.zawieszenie,
          pomiarKolka: snapForm.pomiarKolka,
          kryza: snapForm.kryza,
          uwagiKrawcowej: clampString(form.uwagiKrawcowej, BLUEPRINT_LIMITS.UWAGI_MAX),
          iloscZamowienia: Math.max(1, Math.round(Number(snapForm.iloscZamowienia) || 1)),
          fabricRef: snapForm.selectedFabric?.referencja || '',
          readyMadeRef: snapForm.selectedReadyMade?.referencja || '',
          kolkaRef: snapForm.selectedKolka?.referencja || '',
          tasmaKolkaRef: snapForm.selectedTasmaKolka?.referencja || '',
          tasmaMarszczacaRef: snapForm.selectedTasmaMarszczaca?.referencja || '',
          selectedNici: snapForm.selectedNici,
          workflowStatus: 'nowe',
          ...(customerLabel.trim() ? { opisKlienta: clampString(customerLabel, 60) } : {}),
          ...(/^\d{4}-\d{2}-\d{2}$/.test(pickupDate.trim()) ? { pickupDate: pickupDate.trim() } : {}),
        },
        lineItems: quoteItems.map((item) => ({
          referencja: item.referencja,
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
      setCustomerLabel('');
      setPickupDate('');
      setDuplicateMatches(null);
      setSaveModalOpen(false);
      setSaveFeedback({
        kind: 'success',
        text: confirmedReplace
          ? canModifyExisting
            ? `Zlecenie nr ${cleanNum} zostało zaktualizowane w bazie sklepu.`
            : `Zapisano nową wersję zlecenia nr ${cleanNum} w bazie sklepu.`
          : `Zlecenie nr ${cleanNum} zostało zapisane w bazie sklepu.`,
      });
    } catch (err) {
      const rawMsg = err instanceof Error ? err.message : '';
      setSaveFeedback({
        kind: 'error',
        text:
          rawMsg.includes('Missing or insufficient permissions') || rawMsg.includes('permission-denied')
            ? 'Brak uprawnień w bazie Firebase (uslugi-szycia) — opublikuj zaktualizowany plik firestore.rules w Firebase Console (Firestore → Security → Rules → Publish).'
            : rawMsg || 'Nie udało się zapisać projektu.',
      });
    } finally {
      setSavingProject(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5 lg:h-full lg:min-h-0 print:block print:h-auto">
      {/* Compact single-row header bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBackToMenu && (
            <button
              type="button"
              onClick={onBackToMenu}
              className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
              title="Wróć do menu wyboru usług"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Menu</span>
            </button>
          )}
          <div className="flex items-baseline gap-2.5 min-w-0">
            <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight whitespace-nowrap">
              {activeServiceDef.label}
            </h1>
            <span className="hidden sm:inline text-xs text-slate-500 truncate">
              Sklep {store.numer} {store.nazwa} ·{' '}
              {isShortening
                ? 'Dobierz gotowiec, stronę skracania i wysokość docelową'
                : 'Dobierz typ dekoracji, wymiary oraz materiały'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleReset}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
            <span>Wyczyść</span>
          </button>
        </div>
      </div>

      {/* Barcode Scan Toast Feedback */}
      {scanNotice && (
        <div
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

      {/* Undo Reset Toast Banner */}
      {undoSnapshot && (
        <div className="no-print px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-900 text-white text-xs flex items-center justify-between gap-3 shrink-0 shadow-xs">
          <span>Wyczyszczono formularz i wycenę.</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleUndoReset}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-100 rounded-md transition-colors whitespace-nowrap"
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

      {saveFeedback && (
        <div
          className={`no-print px-3.5 py-2 rounded-lg border text-xs flex items-center justify-between shrink-0 ${
            saveFeedback.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{saveFeedback.text}</span>
          <button
            type="button"
            onClick={() => setSaveFeedback(null)}
            className="p-1 hover:opacity-70"
            aria-label="Zamknij komunikat"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Dedicated Professional A4 Customer Printout */}
      <PrintableQuoteSheet
        store={store}
        orderNumber={activeOrderNumber}
        type={calculatedSnapshot?.type ?? null}
        style={calculatedSnapshot?.style ?? null}
        form={{
          ...(calculatedSnapshot?.form ?? form),
          uwagiKrawcowej: form.uwagiKrawcowej,
        }}
        items={quoteItems}
        totalAmount={totalAmount}
        ringsCount={formulaResults.ilosc_kolek}
        szelkiCount={formulaResults.ilosc_szelek}
      />

      {/* Main full-width 3-column desktop layout — locked to viewport on desktop with independent card scrolling */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(300px,1.02fr)_minmax(360px,1.22fr)_minmax(270px,1fr)] gap-3 lg:flex-1 lg:min-h-0 items-stretch print:hidden">
        {/* Column 1: Configuration Form (pinned footer, internal scroll when many options appear) */}
        <section className="no-print bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col overflow-hidden lg:h-full lg:min-h-0">
          <form
            id="calculator-main-form"
            onSubmit={(e) => {
              e.preventDefault();
              handleCalculate();
            }}
            noValidate
            autoComplete="off"
            className="flex flex-col lg:h-full lg:min-h-0"
          >
            <div className="p-3.5 lg:p-3 flex flex-col gap-2.5 lg:gap-2 lg:flex-1 lg:min-h-0 lg:overflow-y-auto">
              {/* Service-specific primary selectors */}
              <div className="space-y-2">

                {!isShortening && (
                  <div>
                    <span
                      className={`block text-xs font-semibold mb-1 ${
                        missingFields.type ? 'text-rose-700' : 'text-slate-600'
                      }`}
                    >
                      Rodzaj dekoracji
                    </span>
                    <div
                      className={`grid grid-cols-2 gap-2 rounded-lg transition-colors ${
                        missingFields.type ? 'ring-2 ring-rose-500/40 p-0.5 -m-0.5' : ''
                      }`}
                    >
                      {CURTAIN_TYPES.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            setType(t);
                            setMissingFields((prev) => ({ ...prev, type: false }));
                            setForm((prev) => ({
                              ...prev,
                              selectedFabric: null,
                            }));
                            setFabricQuery('');
                          }}
                          className={`min-h-[40px] lg:min-h-[36px] px-3 py-1.5 text-sm font-semibold rounded-lg border transition-colors ${
                            type === t
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {isShortening && (
                  <div>
                    <span className="block text-xs font-semibold text-slate-600 mb-1">
                      Skąd skracamy gotowiec?
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setForm((prev) => ({ ...prev, kierunekSkracania: 'dol' }));
                          setMissingFields((prev) => ({ ...prev, style: false }));
                          setFormHint(null);
                        }}
                        className={`min-h-[40px] lg:min-h-[36px] px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                          form.kierunekSkracania === 'dol'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        Od dołu
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setForm((prev) => ({ ...prev, kierunekSkracania: 'gora' }));
                          setFormHint(null);
                        }}
                        className={`min-h-[40px] lg:min-h-[36px] px-3 py-1.5 text-xs sm:text-sm font-semibold rounded-lg border transition-colors ${
                          form.kierunekSkracania === 'gora'
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        Od góry
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                      {form.kierunekSkracania === 'dol'
                        ? 'Samo skracanie gotowca od dołu — cena zależy wyłącznie od szerokości.'
                        : 'Skracanie od góry wymaga ponownego wykończenia góry — wybierz docelowe zawieszenie poniżej.'}
                    </p>
                  </div>
                )}

                {!isShorteningBottom && (
                  <div>
                    <span
                      className={`block text-xs font-semibold mb-1 ${
                        missingFields.style ? 'text-rose-700' : 'text-slate-600'
                      }`}
                    >
                      {isShorteningTop ? 'Nowe zawieszenie u góry' : 'Styl zawieszenia'}
                    </span>
                    <div
                      className={`grid grid-cols-5 gap-1.5 rounded-lg transition-colors ${
                        missingFields.style ? 'ring-2 ring-rose-500/40 p-0.5 -m-0.5' : ''
                      }`}
                    >
                      {CURTAIN_STYLES.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            setStyle(s);
                            setMissingFields((prev) => ({ ...prev, style: false }));
                          }}
                          className={`min-h-[38px] lg:min-h-[34px] px-1.5 py-1.5 text-xs sm:text-[13px] font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                            style === s
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <hr className="border-slate-100" />

              {/* Fabric Autocomplete (hidden in Skracanie gotowca mode) */}
              {!isShortening && (
                <div className="relative">
                  <label
                    htmlFor="calc-fabric-search"
                    className={`block text-xs font-semibold mb-1 ${
                      missingFields.fabric ? 'text-rose-700' : 'text-slate-600'
                    }`}
                  >
                    {type === 'Firany'
                      ? 'Firana z katalogu'
                      : type === 'Zasłony'
                        ? 'Tkanina zasłonowa'
                        : 'Tkanina / firana z katalogu'}
                  </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="calc-fabric-search"
                    type="text"
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    aria-autocomplete="list"
                    data-form-type="other"
                    data-usb-direct="true"
                    value={fabricQuery}
                    onFocus={() => {
                      if (!form.selectedFabric && fabricQuery.trim().length >= MIN_SEARCH_QUERY_LENGTH) {
                        setFabricOpen(true);
                      }
                    }}
                    onBlur={() => setTimeout(() => setFabricOpen(false), 180)}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFabricQuery(val);
                      if (val.trim() === '') {
                        setForm((prev) => ({ ...prev, selectedFabric: null }));
                      }
                      setFabricOpen(val.trim().length >= MIN_SEARCH_QUERY_LENGTH);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const trimmed = fabricQuery.trim();
                        if (!trimmed) return;
                        e.preventDefault();
                        const exact = findProductByBarcode(fabrics, trimmed);
                        if (exact) {
                          selectFabricProduct(exact.product);
                          return;
                        }
                        if (filteredFabrics.length > 0) {
                          const picked = filteredFabrics[fabricHighlightIdx] || filteredFabrics[0];
                          if (picked) {
                            selectFabricProduct(picked);
                            return;
                          }
                        }
                        // If a different category barcode (e.g. gotowiec, nici, kółka) was scanned here, route it
                        handleBarcodeScan(trimmed, 'usb');
                        return;
                      }
                      if (!fabricOpen || filteredFabrics.length === 0) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setFabricHighlightIdx((i) => Math.min(filteredFabrics.length - 1, i + 1));
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setFabricHighlightIdx((i) => Math.max(0, i - 1));
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        setFabricOpen(false);
                      }
                    }}
                    placeholder={
                      catalogLoading
                        ? 'Ładowanie katalogu sklepu...'
                        : 'Wpisz min. 3 znaki (ref., EAN lub nazwa)...'
                    }
                    className={`w-full min-h-[40px] lg:min-h-[36px] pl-9 pr-10 py-1.5 text-sm border rounded-lg focus:outline-none focus:ring-2 ${
                      missingFields.fabric
                        ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                        : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                    }`}
                  />
                  {fabricQuery || form.selectedFabric ? (
                    <button
                      type="button"
                      onClick={() => {
                        setForm((prev) => ({ ...prev, selectedFabric: null }));
                        setFabricQuery('');
                        setFabricOpen(false);
                      }}
                      className="absolute right-0.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-md"
                      aria-label="Wyczyść wybraną tkaninę"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setScannerOpen(true)}
                      className="absolute right-0.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors"
                      title="Zeskanuj kod EAN tkaniny"
                      aria-label="Zeskanuj kod EAN tkaniny"
                    >
                      <ScanBarcode className="w-4 h-4" />
                    </button>
                  )}
                </div>
                {fabricOpen && fabricQuery.trim().length >= MIN_SEARCH_QUERY_LENGTH && (
                  <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                    {catalogLoading ? (
                      <div className="px-3 py-3 text-xs text-slate-500 flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                        <span>Ładowanie katalogu sklepu...</span>
                      </div>
                    ) : filteredFabrics.length === 0 ? (
                      <div className="px-3 py-2.5 text-xs text-slate-500">
                        Brak pasujących produktów{type ? ` w kategorii ${type}` : ''}. Dodaj je w panelu sklepu.
                      </div>
                    ) : (
                      filteredFabrics.map((p, idx) => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={() => selectFabricProduct(p)}
                          onMouseEnter={() => setFabricHighlightIdx(idx)}
                          className={`w-full text-left px-3 py-2.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-2 transition-colors ${
                            idx === fabricHighlightIdx ? 'bg-emerald-50' : 'hover:bg-emerald-50/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="text-xs font-mono-num font-semibold text-slate-900">
                              {p.referencja} {p.rozmiar ? `· ${p.rozmiar} cm` : ''}
                            </div>
                            <div className="text-xs text-slate-600 truncate">{p.opis}</div>
                          </div>
                          <span className="text-xs font-mono-num font-semibold text-emerald-700 shrink-0">
                            {formatPln(p.cena)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                )}
                </div>
              )}

              {/* Ready-Made Autocomplete (shown in Skracanie gotowca mode) */}
              {isShortening && (
                <div className="relative">
                  <label
                    htmlFor="calc-readymade-search"
                    className={`block text-xs font-semibold mb-1 ${
                      missingFields.readyMade ? 'text-rose-700' : 'text-slate-600'
                    }`}
                  >
                    Gotowiec z katalogu (firana lub zasłona)
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="calc-readymade-search"
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-autocomplete="list"
                      data-form-type="other"
                      data-usb-direct="true"
                      value={readyMadeQuery}
                      onFocus={() => {
                        if (!form.selectedReadyMade && readyMadeQuery.trim().length >= MIN_SEARCH_QUERY_LENGTH) {
                          setReadyMadeOpen(true);
                        }
                      }}
                      onBlur={() => setTimeout(() => setReadyMadeOpen(false), 180)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setReadyMadeQuery(val);
                        if (val.trim() === '') {
                          setForm((prev) => ({ ...prev, selectedReadyMade: null }));
                        }
                        setReadyMadeOpen(val.trim().length >= MIN_SEARCH_QUERY_LENGTH);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const trimmed = readyMadeQuery.trim();
                          if (!trimmed) return;
                          e.preventDefault();
                          const exact = findProductByBarcode(readyMadeList, trimmed);
                          if (exact) {
                            selectReadyMadeProduct(exact.product);
                            return;
                          }
                          if (filteredReadyMade.length > 0) {
                            const picked =
                              filteredReadyMade[readyMadeHighlightIdx] || filteredReadyMade[0];
                            if (picked) {
                              selectReadyMadeProduct(picked);
                              return;
                            }
                          }
                          handleBarcodeScan(trimmed, 'usb');
                          return;
                        }
                        if (!readyMadeOpen || filteredReadyMade.length === 0) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setReadyMadeHighlightIdx((i) => Math.min(filteredReadyMade.length - 1, i + 1));
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setReadyMadeHighlightIdx((i) => Math.max(0, i - 1));
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setReadyMadeOpen(false);
                        }
                      }}
                      placeholder={
                        catalogLoading
                          ? 'Ładowanie katalogu sklepu...'
                          : 'Wpisz min. 3 znaki (ref., EAN lub gotowiec)...'
                      }
                      className={`w-full min-h-[40px] lg:min-h-[36px] pl-9 pr-10 py-1.5 text-sm border rounded-lg focus:outline-none focus:ring-2 ${
                        missingFields.readyMade
                          ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                          : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                      }`}
                    />
                    {readyMadeQuery || form.selectedReadyMade ? (
                      <button
                        type="button"
                        onClick={() => {
                          setForm((prev) => ({ ...prev, selectedReadyMade: null }));
                          setReadyMadeQuery('');
                          setReadyMadeOpen(false);
                        }}
                        className="absolute right-0.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-md"
                        aria-label="Wyczyść wybrany gotowiec"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="absolute right-0.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors"
                        title="Zeskanuj kod EAN gotowca"
                        aria-label="Zeskanuj kod EAN gotowca"
                      >
                        <ScanBarcode className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {form.selectedReadyMade && (
                    <div className="mt-1 text-[11px] text-slate-500 leading-snug">
                      <span className="font-semibold text-slate-600">
                        {form.selectedReadyMade.category === 'firanygotowe' ? 'Firana gotowa' : 'Zasłona gotowa'}
                      </span>
                      {' · '}
                      {selectedReadyMadeDims.widthCm && selectedReadyMadeDims.heightCm ? (
                        <>
                          rozmiar:{' '}
                          <span className="font-mono-num font-semibold text-slate-700">
                            {selectedReadyMadeDims.widthCm}×{selectedReadyMadeDims.heightCm} cm
                          </span>{' '}
                          · cena:{' '}
                        </>
                      ) : (
                        'cena: '
                      )}
                      <span className="font-mono-num font-semibold text-emerald-700">
                        {formatPln(form.selectedReadyMade.cena)} / szt.
                      </span>
                    </div>
                  )}
                  {readyMadeOpen && readyMadeQuery.trim().length >= MIN_SEARCH_QUERY_LENGTH && (
                    <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                      {catalogLoading ? (
                        <div className="px-3 py-3 text-xs text-slate-500 flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                          <span>Ładowanie katalogu sklepu...</span>
                        </div>
                      ) : filteredReadyMade.length === 0 ? (
                        <div className="px-3 py-2.5 text-xs text-slate-500">
                          Brak pasujących gotowców w katalogu.
                        </div>
                      ) : (
                        filteredReadyMade.map((p, idx) => (
                          <button
                            key={p.id}
                            type="button"
                            onMouseDown={() => selectReadyMadeProduct(p)}
                            onMouseEnter={() => setReadyMadeHighlightIdx(idx)}
                            className={`w-full text-left px-3 py-2.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-2 transition-colors ${
                              idx === readyMadeHighlightIdx ? 'bg-emerald-50' : 'hover:bg-emerald-50/60'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-mono-num font-semibold text-slate-900 flex items-center gap-1.5">
                                <span>
                                  {p.referencja} {p.rozmiar ? `· ${p.rozmiar} cm` : ''}
                                </span>
                                <span className="font-sans text-[10px] font-medium text-slate-500">
                                  ({p.category === 'firanygotowe' ? 'Firana' : 'Zasłona'})
                                </span>
                              </div>
                              <div className="text-xs text-slate-600 truncate">{p.opis}</div>
                            </div>
                            <span className="text-xs font-mono-num font-semibold text-emerald-700 shrink-0">
                              {formatPln(p.cena)}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Core Dimensions & Finishing — smart 2-column pairing for compact viewport fit */}
              <div className="space-y-2">
                {/* Width & Height side-by-side */}
                <div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="calc-szerokosc"
                        className={`block text-xs font-medium mb-1 ${
                          missingFields.szerokosc ? 'text-rose-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {isShortening
                          ? 'Szerokość gotowca (cm)'
                          : isDualPrintCurtainConfig(type, style, form.tryb)
                            ? 'Szerokość na płasko (cm)'
                            : 'Szerokość (cm)'}
                      </label>
                      <input
                        ref={szerokoscInputRef}
                        id="calc-szerokosc"
                        type="number"
                        inputMode="decimal"
                        min={10}
                        max={2000}
                        step="any"
                        value={form.szerokosc}
                        placeholder="np. 140"
                        onChange={(e) => {
                          const val = parseNumericInput(e.target.value);
                          setForm((p) => ({ ...p, szerokosc: val }));
                          if (Number(val) > 0) {
                            setMissingFields((prev) => ({ ...prev, szerokosc: false }));
                          }
                        }}
                        className={`w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm font-mono-num border rounded-lg focus:outline-none focus:ring-2 ${
                          missingFields.szerokosc
                            ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                            : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                        }`}
                      />
                      {isDualPrintCurtainConfig(type, style, form.tryb) &&
                        Number(form.szerokosc) > 0 && (() => {
                          if (style === 'Taśma') {
                            const tapeRatio = Number(form.selectedTasmaMarszczaca?.marszczenie) || 2;
                            const tapeWidth = getTapeGatheredWidthCm(Number(form.szerokosc), tapeRatio);
                            return (
                              <p className="mt-1 text-[11px] text-emerald-800 leading-tight">
                                Po zmarszczeniu (1:{tapeRatio}):{' '}
                                <span className="font-mono-num font-semibold whitespace-nowrap">
                                  ok. {tapeWidth} cm
                                </span>
                              </p>
                            );
                          }
                          const range = getEyeletGatheredRangeCm(Number(form.szerokosc));
                          return (
                            <p className="mt-1 text-[11px] text-emerald-800 leading-tight">
                              Po zmarszczeniu:{' '}
                              <span className="font-mono-num font-semibold whitespace-nowrap">
                                ok. {range.minCm}–{range.maxCm} cm
                              </span>
                            </p>
                          );
                        })()}
                    </div>

                    <div>
                      <label
                        htmlFor="calc-wysokosc"
                        className={`block text-xs font-medium mb-1 ${
                          missingFields.wysokosc ? 'text-rose-700 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {isShortening ? 'Wysokość docelowa (cm)' : 'Wysokość (cm)'}
                      </label>
                      <input
                        ref={wysokoscInputRef}
                        id="calc-wysokosc"
                        type="number"
                        inputMode="decimal"
                        min={10}
                        max={1000}
                        step="any"
                        value={form.wysokosc}
                        placeholder="np. 250"
                        onChange={(e) => {
                          const val = parseNumericInput(e.target.value);
                          setForm((p) => ({ ...p, wysokosc: val }));
                          if (Number(val) > 0) {
                            setMissingFields((prev) => ({ ...prev, wysokosc: false }));
                          }
                        }}
                        className={`w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm font-mono-num border rounded-lg focus:outline-none focus:ring-2 ${
                          missingFields.wysokosc
                            ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                            : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Full-width shortening dimension hints underneath the pair */}
                  {isShortening && (
                    <div className="mt-1 space-y-0.5">
                      <div
                        className={`text-[11px] leading-snug ${
                          liveShorteningTier?.exceedsMaxTier ? 'text-amber-800 font-medium' : 'text-slate-500'
                        }`}
                      >
                        {liveShorteningTier ? (
                          <>
                            Próg cennika: <span className="font-semibold text-slate-700">{liveShorteningTier.rangeLabel}</span>{' '}
                            · ref. <span className="font-mono-num">{liveShorteningTier.referencja}</span> ·{' '}
                            <span className="font-mono-num font-semibold text-emerald-700">
                              {formatPln(liveShorteningTier.cena)} / szt.
                            </span>
                          </>
                        ) : (
                          'Stawka z cennika sklepu dobiera się automatycznie: do 150 cm / 151–200 cm / 201–300 cm.'
                        )}
                      </div>
                      {selectedReadyMadeDims.heightCm &&
                        Number(form.wysokosc) > selectedReadyMadeDims.heightCm && (
                          <div className="text-[11px] text-amber-800 font-medium leading-snug">
                            Uwaga: wysokość docelowa ({form.wysokosc} cm) jest większa niż oryginalna wysokość gotowca (
                            {selectedReadyMadeDims.heightCm} cm).
                          </div>
                        )}
                      {selectedReadyMadeDims.heightCm &&
                        Number(form.wysokosc) > 0 &&
                        Number(form.wysokosc) < selectedReadyMadeDims.heightCm && (
                          <div className="text-[11px] text-rose-700 font-medium leading-snug">
                            Odcinamy:{' '}
                            <span className="font-mono-num font-semibold">
                              −{Math.round((selectedReadyMadeDims.heightCm - Number(form.wysokosc)) * 10) / 10} cm
                            </span>{' '}
                            (z {selectedReadyMadeDims.heightCm} cm na {form.wysokosc} cm)
                          </div>
                        )}
                    </div>
                  )}
                </div>

                {!isShorteningBottom && style === 'Kółka' && (
                  <div>
                    <label
                      htmlFor="calc-pomiar-kolka"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Sposób pomiaru wysokości
                    </label>
                    <select
                      id="calc-pomiar-kolka"
                      value={form.pomiarKolka}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          pomiarKolka: e.target.value === 'gora' ? 'gora' : 'drazek',
                        }))
                      }
                      className="w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    >
                      <option value="drazek">
                        Od górnej krawędzi kółka
                      </option>
                      <option value="gora">
                        Od góry zasłony (całkowita wysokość tkaniny)
                      </option>
                    </select>
                  </div>
                )}

                {!isShorteningBottom && (style === 'Szelki' || style === 'Taśma') && (
                  <div>
                    <label
                      htmlFor="calc-zawieszenie"
                      className="block text-xs font-medium text-slate-600 mb-1"
                    >
                      Sposób pomiaru wysokości
                    </label>
                    <select
                      id="calc-zawieszenie"
                      value={form.zawieszenie}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, zawieszenie: e.target.value === 'dol' ? 'dol' : 'gora' }))
                      }
                      className="w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                    >
                      {style === 'Szelki' ? (
                        <>
                          <option value="gora">Od góry szelki / drążka (z szelkami)</option>
                          <option value="dol">Od dołu szelki (sama tkanina)</option>
                        </>
                      ) : (
                        <>
                          <option value="gora">Od góry drążka / karnisza</option>
                          <option value="dol">Od dołu żabki / haczyka</option>
                        </>
                      )}
                    </select>
                  </div>
                )}

                {/* Paired finishing numeric options (automatically 2-column when 2 apply, 1-column when 1 applies) */}
                {(usesBottomHemField(type, style, form.tryb) ||
                  (!isShorteningBottom &&
                    ((style === 'Taśma' && form.zawieszenie === 'dol') ||
                      style === 'Żabki' ||
                      style === 'Tunel'))) && (
                  <div className="grid grid-cols-2 gap-2.5">
                    {usesBottomHemField(type, style, form.tryb) && (
                      <div
                        className={
                          !isShorteningBottom &&
                          ((style === 'Taśma' && form.zawieszenie === 'dol') ||
                            style === 'Żabki' ||
                            style === 'Tunel')
                            ? ''
                            : 'col-span-2'
                        }
                      >
                        <label
                          htmlFor="calc-obszycie"
                          className={`block text-xs mb-1 ${
                            missingFields.obszycie
                              ? 'text-rose-700 font-semibold'
                              : 'font-medium text-slate-600'
                          }`}
                        >
                          Obszycie dolne (cm)
                        </label>
                        <input
                          id="calc-obszycie"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={50}
                          step="0.5"
                          value={form.obszycie}
                          placeholder="np. 5"
                          onChange={(e) => {
                            const val = parseNumericInput(e.target.value);
                            setForm((p) => ({ ...p, obszycie: val }));
                            if (val !== '') setMissingFields((prev) => ({ ...prev, obszycie: false }));
                          }}
                          className={`w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm font-mono-num border rounded-lg focus:outline-none focus:ring-2 ${
                            missingFields.obszycie
                              ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                              : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                          }`}
                        />
                        {type === 'Firany' && (
                          <p className="mt-1 text-[11px] text-slate-500 leading-tight">
                            0 cm = ołowianka (fabryczny dół)
                          </p>
                        )}
                      </div>
                    )}

                    {!isShorteningBottom && style === 'Taśma' && form.zawieszenie === 'dol' && (
                      <div className={usesBottomHemField(type, style, form.tryb) ? '' : 'col-span-2'}>
                        <label
                          htmlFor="calc-kryza"
                          className={`block text-xs mb-1 ${
                            missingFields.kryza
                              ? 'text-rose-700 font-semibold'
                              : 'font-medium text-slate-600'
                          }`}
                        >
                          Kryza (cm)
                        </label>
                        <input
                          id="calc-kryza"
                          type="text"
                          inputMode="decimal"
                          value={form.kryza}
                          onChange={(e) => {
                            const val = e.target.value.slice(0, 12);
                            setForm((p) => ({ ...p, kryza: val }));
                            if (val.trim() !== '') {
                              setMissingFields((prev) => ({ ...prev, kryza: false }));
                            }
                          }}
                          placeholder="np. 2 (lub 0)"
                          className={`w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm font-mono-num border rounded-lg focus:outline-none focus:ring-2 ${
                            missingFields.kryza
                              ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                              : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                          }`}
                        />
                      </div>
                    )}

                    {!isShorteningBottom && style === 'Żabki' && (
                      <div className={usesBottomHemField(type, style, form.tryb) ? '' : 'col-span-2'}>
                        <label
                          htmlFor="calc-obszycie-gora"
                          className={`block text-xs mb-1 ${
                            missingFields.obszycieGora
                              ? 'text-rose-700 font-semibold'
                              : 'font-medium text-slate-600'
                          }`}
                        >
                          Obszycie górne (cm)
                        </label>
                        <input
                          id="calc-obszycie-gora"
                          type="number"
                          inputMode="decimal"
                          min={0}
                          max={30}
                          step="0.5"
                          value={form.obszycieGora}
                          placeholder="np. 5"
                          onChange={(e) => {
                            const val = parseNumericInput(e.target.value);
                            setForm((p) => ({ ...p, obszycieGora: val }));
                            if (val !== '') {
                              setMissingFields((prev) => ({ ...prev, obszycieGora: false }));
                            }
                          }}
                          className={`w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm font-mono-num border rounded-lg focus:outline-none focus:ring-2 ${
                            missingFields.obszycieGora
                              ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                              : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                          }`}
                        />
                      </div>
                    )}

                    {!isShorteningBottom && style === 'Tunel' && (
                      <div className={usesBottomHemField(type, style, form.tryb) ? '' : 'col-span-2'}>
                        <label
                          htmlFor="calc-tunel"
                          className={`block text-xs mb-1 ${
                            missingFields.wysokoscTunelu
                              ? 'text-rose-700 font-semibold'
                              : 'font-medium text-slate-600'
                          }`}
                        >
                          Wysokość tunelu (cm)
                        </label>
                        <input
                          id="calc-tunel"
                          type="number"
                          inputMode="decimal"
                          min={2}
                          max={30}
                          step="0.5"
                          value={form.wysokoscTunelu}
                          placeholder="np. 8"
                          onChange={(e) => {
                            const val = parseNumericInput(e.target.value);
                            setForm((p) => ({ ...p, wysokoscTunelu: val }));
                            if (Number(val) > 0) {
                              setMissingFields((prev) => ({ ...prev, wysokoscTunelu: false }));
                            }
                          }}
                          className={`w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm font-mono-num border rounded-lg focus:outline-none focus:ring-2 ${
                            missingFields.wysokoscTunelu
                              ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                              : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                          }`}
                        />
                      </div>
                    )}
                  </div>
                )}

                {!isShorteningBottom && style === 'Szelki' && (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label
                        htmlFor="calc-szer-szelki"
                        className={`block text-xs mb-1 ${
                          missingFields.szerokoscSzelki
                            ? 'text-rose-700 font-semibold'
                            : 'font-medium text-slate-600'
                        }`}
                      >
                        Szerokość szelki (cm)
                      </label>
                      <input
                        id="calc-szer-szelki"
                        type="number"
                        inputMode="decimal"
                        min={2}
                        max={30}
                        step="0.5"
                        value={form.szerokoscSzelki}
                        placeholder="np. 8"
                        onChange={(e) => {
                          const val = parseNumericInput(e.target.value);
                          setForm((p) => ({ ...p, szerokoscSzelki: val }));
                          if (Number(val) > 0) {
                            setMissingFields((prev) => ({ ...prev, szerokoscSzelki: false }));
                          }
                        }}
                        className={`w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm font-mono-num border rounded-lg focus:outline-none focus:ring-2 ${
                          missingFields.szerokoscSzelki
                            ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                            : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                        }`}
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="calc-wys-szelki"
                        className={`block text-xs mb-1 ${
                          missingFields.wysokoscSzelki
                            ? 'text-rose-700 font-semibold'
                            : 'font-medium text-slate-600'
                        }`}
                      >
                        Wysokość szelki (cm)
                      </label>
                      <input
                        id="calc-wys-szelki"
                        type="number"
                        inputMode="decimal"
                        min={2}
                        max={30}
                        step="0.5"
                        value={form.wysokoscSzelki}
                        placeholder="np. 10"
                        onChange={(e) => {
                          const val = parseNumericInput(e.target.value);
                          setForm((p) => ({ ...p, wysokoscSzelki: val }));
                          if (Number(val) > 0) {
                            setMissingFields((prev) => ({ ...prev, wysokoscSzelki: false }));
                          }
                        }}
                        className={`w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm font-mono-num border rounded-lg focus:outline-none focus:ring-2 ${
                          missingFields.wysokoscSzelki
                            ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                            : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                        }`}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Live Fabric Bolt Limit Warning */}
              {liveBoltWarning && (
                <div
                  role="alert"
                  className={`rounded-lg border px-2.5 py-2 text-xs flex items-start gap-2 ${
                    liveBoltWarning.severity === 'error'
                      ? 'bg-rose-50 border-rose-200 text-rose-900'
                      : 'bg-amber-50 border-amber-200 text-amber-900'
                  }`}
                >
                  <AlertTriangle
                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                      liveBoltWarning.severity === 'error' ? 'text-rose-600' : 'text-amber-600'
                    }`}
                  />
                  <div className="space-y-0.5 leading-snug">
                    <div className="font-semibold">{liveBoltWarning.title}</div>
                    <p className="opacity-90">{liveBoltWarning.message}</p>
                  </div>
                </div>
              )}

              {/* Style-specific accessories (hidden when shortening from bottom only) */}
              {!isShorteningBottom && style === 'Kółka' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label
                      htmlFor="calc-kolka"
                      className={`block text-xs mb-1 ${
                        missingFields.kolka
                          ? 'text-rose-700 font-semibold'
                          : 'font-medium text-slate-600'
                      }`}
                    >
                      Kółka do zasłon
                    </label>
                    <select
                      id="calc-kolka"
                      value={form.selectedKolka?.id || ''}
                      onChange={(e) => {
                        const found = kolkaList.find((k) => k.id === e.target.value) || null;
                        setForm((p) => ({ ...p, selectedKolka: found }));
                        if (found) setMissingFields((prev) => ({ ...prev, kolka: false }));
                      }}
                      className={`w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm border rounded-lg bg-white focus:outline-none focus:ring-2 ${
                        missingFields.kolka
                          ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                          : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                      }`}
                    >
                      <option value="">— Kolor kółek —</option>
                      {kolkaList.map((k) => (
                        <option key={k.id} value={k.id}>
                          {getKolkaColorLabel(k)}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label
                      htmlFor="calc-tasma-kolka"
                      className={`block text-xs mb-1 ${
                        missingFields.tasmaKolka
                          ? 'text-rose-700 font-semibold'
                          : 'font-medium text-slate-600'
                      }`}
                    >
                      Taśma do kółek
                    </label>
                    <select
                      id="calc-tasma-kolka"
                      value={form.selectedTasmaKolka?.id || ''}
                      onChange={(e) => {
                        const found = tasmyKolkaList.find((t) => t.id === e.target.value) || null;
                        setForm((p) => ({ ...p, selectedTasmaKolka: found }));
                        if (found) setMissingFields((prev) => ({ ...prev, tasmaKolka: false }));
                      }}
                      className={`w-full min-h-[40px] lg:min-h-[36px] px-2.5 py-1.5 text-sm border rounded-lg bg-white focus:outline-none focus:ring-2 ${
                        missingFields.tasmaKolka
                          ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                          : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                      }`}
                    >
                      <option value="">— Taśma usztywn. —</option>
                      {tasmyKolkaList.map((t) => (
                        <option key={t.id} value={t.id}>
                          {getTasmaKolkaShortLabel(t)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {!isShorteningBottom && style === 'Taśma' && (
                <div className="relative">
                  <label
                    htmlFor="calc-tasma-marsz"
                    className={`block text-xs mb-1 ${
                      missingFields.tasmaMarszczaca
                        ? 'text-rose-700 font-semibold'
                        : 'font-medium text-slate-600'
                    }`}
                  >
                    Taśma marszcząca
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="calc-tasma-marsz"
                      type="text"
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      aria-autocomplete="list"
                      data-form-type="other"
                      data-usb-direct="true"
                      value={tasmaQuery}
                      onFocus={() => {
                        if (!form.selectedTasmaMarszczaca && tasmaQuery.trim().length >= MIN_SEARCH_QUERY_LENGTH) {
                          setTasmaOpen(true);
                        }
                      }}
                      onBlur={() => setTimeout(() => setTasmaOpen(false), 180)}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTasmaQuery(val);
                        if (val.trim() === '') {
                          setForm((prev) => ({ ...prev, selectedTasmaMarszczaca: null }));
                        }
                        setTasmaOpen(val.trim().length >= MIN_SEARCH_QUERY_LENGTH);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          const trimmed = tasmaQuery.trim();
                          if (!trimmed) return;
                          e.preventDefault();
                          const exact = findProductByBarcode(tasmyMarszczaceList, trimmed);
                          if (exact) {
                            selectTasmaProduct(exact.product);
                            return;
                          }
                          if (filteredTasmy.length > 0) {
                            const picked = filteredTasmy[tasmaHighlightIdx] || filteredTasmy[0];
                            if (picked) {
                              selectTasmaProduct(picked);
                              return;
                            }
                          }
                          handleBarcodeScan(trimmed, 'usb');
                          return;
                        }
                        if (!tasmaOpen || filteredTasmy.length === 0) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setTasmaHighlightIdx((i) => Math.min(filteredTasmy.length - 1, i + 1));
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setTasmaHighlightIdx((i) => Math.max(0, i - 1));
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setTasmaOpen(false);
                        }
                      }}
                      placeholder={
                        catalogLoading
                          ? 'Ładowanie taśm...'
                          : 'Wpisz min. 3 znaki (ref., EAN lub nazwa taśmy)...'
                      }
                      className={`w-full min-h-[40px] lg:min-h-[36px] pl-9 pr-10 py-1.5 text-sm border rounded-lg focus:outline-none focus:ring-2 ${
                        missingFields.tasmaMarszczaca
                          ? 'border-rose-400 bg-rose-50/40 focus:ring-rose-500/20 focus:border-rose-500'
                          : 'border-slate-300 focus:ring-emerald-600/20 focus:border-emerald-600'
                      }`}
                    />
                    {tasmaQuery || form.selectedTasmaMarszczaca ? (
                      <button
                        type="button"
                        onClick={() => {
                          setForm((prev) => ({ ...prev, selectedTasmaMarszczaca: null }));
                          setTasmaQuery('');
                          setTasmaOpen(false);
                        }}
                        className="absolute right-0.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-md"
                        aria-label="Wyczyść wybraną taśmę"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setScannerOpen(true)}
                        className="absolute right-0.5 top-1/2 -translate-y-1/2 w-9 h-9 flex items-center justify-center text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors"
                        title="Zeskanuj kod EAN taśmy"
                        aria-label="Zeskanuj kod EAN taśmy"
                      >
                        <ScanBarcode className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  {tasmaOpen && tasmaQuery.trim().length >= MIN_SEARCH_QUERY_LENGTH && (
                    <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
                      {catalogLoading ? (
                        <div className="px-3 py-3 text-xs text-slate-500 flex items-center gap-2">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                          <span>Ładowanie taśm sklepu...</span>
                        </div>
                      ) : filteredTasmy.length === 0 ? (
                        <div className="px-3 py-2.5 text-xs text-slate-500">
                          Brak pasujących taśm marszczących.
                        </div>
                      ) : (
                        filteredTasmy.map((t, idx) => (
                          <button
                            key={t.id}
                            type="button"
                            onMouseDown={() => selectTasmaProduct(t)}
                            onMouseEnter={() => setTasmaHighlightIdx(idx)}
                            className={`w-full text-left px-3 py-2.5 border-b border-slate-100 last:border-0 flex items-center justify-between gap-2 transition-colors ${
                              idx === tasmaHighlightIdx ? 'bg-emerald-50' : 'hover:bg-emerald-50/60'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-mono-num font-semibold text-slate-900">
                                {t.referencja} · {t.rozmiar || '5'} cm (1:{t.marszczenie || 2})
                              </div>
                              <div className="text-xs text-slate-600 truncate">{t.opis}</div>
                            </div>
                            <span className="text-xs font-mono-num font-semibold text-emerald-700 shrink-0">
                              {formatPln(t.cena)}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Required Threads (Nici) */}
              <div
                className={`space-y-1.5 pt-0.5 rounded-lg transition-colors ${
                  missingFields.nici ? 'ring-2 ring-rose-400/60 bg-rose-50/40 px-2 py-1' : ''
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-semibold ${
                      missingFields.nici ? 'text-rose-700' : 'text-slate-600'
                    }`}
                  >
                    Nici
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setThreadModalOpen(true);
                    }}
                    className={`min-h-[32px] inline-flex items-center gap-1 px-2 text-xs font-semibold rounded-md transition-colors ${
                      missingFields.nici
                        ? 'text-rose-700 bg-rose-100/70 hover:bg-rose-100'
                        : 'text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50'
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Dodaj nici</span>
                  </button>
                </div>
                {form.selectedNici.length > 0 && (
                  <div className="space-y-1.5">
                    {form.selectedNici.map((t) => (
                      <div
                        key={t.referencja}
                        className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg pl-2.5 pr-1 py-1 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono-num font-semibold text-slate-800">{t.referencja}</span>{' '}
                          <span className="text-slate-600 truncate">{t.opis}</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <input
                            type="number"
                            inputMode="numeric"
                            min={1}
                            max={20}
                            value={t.qty}
                            aria-label={`Ilość nici ${t.referencja}`}
                            onChange={(e) => {
                              const q = Math.max(1, Number(e.target.value) || 1);
                              handleUpdateThreadQty(t.referencja, q);
                            }}
                            className="w-12 h-8 px-1.5 text-center font-mono-num border border-slate-300 rounded bg-white"
                          />
                          <span className="font-mono-num text-slate-700 whitespace-nowrap">
                            {formatPln(t.cena * t.qty)}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveThread(t.referencja)}
                            className="w-9 h-9 flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-md transition-colors"
                            aria-label="Usuń nici"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Quantity — compact inline row */}
              <div className="flex items-center justify-between gap-3 pt-0.5">
                <label
                  htmlFor="calc-ilosc"
                  className="text-xs font-semibold text-slate-600 shrink-0"
                >
                  Ilość sztuk
                </label>
                <div className="flex items-center w-36 border border-slate-300 rounded-lg overflow-hidden bg-white focus-within:ring-2 focus-within:ring-emerald-600/20 focus-within:border-emerald-600 transition-colors">
                  <button
                    type="button"
                    onClick={() => adjustOrderQuantity(-1)}
                    disabled={currentOrderQty <= 1}
                    className="w-10 h-9 sm:h-8 flex items-center justify-center bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 border-r border-slate-200 disabled:opacity-40 disabled:hover:bg-slate-50 disabled:hover:text-slate-600 disabled:cursor-not-allowed transition-colors shrink-0"
                    aria-label="Zmniejsz ilość sztuk"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    id="calc-ilosc"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={50}
                    step="1"
                    value={form.iloscZamowienia}
                    onChange={(e) => handleOrderQuantityInput(e.target.value, false)}
                    onBlur={() => handleOrderQuantityBlur(false)}
                    aria-label="Ilość sztuk"
                    className="w-full min-w-0 h-9 sm:h-8 px-1.5 text-center text-sm font-mono-num font-semibold text-slate-900 bg-white focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                  />
                  <button
                    type="button"
                    onClick={() => adjustOrderQuantity(1)}
                    disabled={currentOrderQty >= 50}
                    className="w-10 h-9 sm:h-8 flex items-center justify-center bg-slate-50 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 border-l border-slate-200 disabled:opacity-40 disabled:hover:bg-slate-50 disabled:hover:text-slate-600 disabled:cursor-not-allowed transition-colors shrink-0"
                    aria-label="Zwiększ ilość sztuk"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Restored seamstress order notes (saved with order & printed on A4/PDF) */}
              <div className="space-y-1">
                <label
                  htmlFor="calc-uwagi-krawcowej"
                  className="block text-[11px] font-semibold text-slate-700"
                >
                  Uwagi dla krawcowej (na wydruk zlecenia)
                </label>
                <textarea
                  id="calc-uwagi-krawcowej"
                  rows={2}
                  maxLength={BLUEPRINT_LIMITS.UWAGI_MAX}
                  value={form.uwagiKrawcowej}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      uwagiKrawcowej: e.target.value.slice(0, BLUEPRINT_LIMITS.UWAGI_MAX),
                    }))
                  }
                  placeholder="np. obszyć boki nicią nr 104, zostawić dłuższy szew u dołu..."
                  className="w-full px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 border border-slate-300 rounded-lg bg-white resize-none h-[54px] focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              {/* Persistent diagnostic admin note (auto-expanded when saved note exists) */}
              <AdminNoteField
                id="calc-uwagi-admin"
                storeId={store.id}
                noteKey={buildCalculatorAdminNoteKey(form.tryb, type, style)}
                scopeLabel={
                  type && style
                    ? `${form.tryb === 'skracanie' ? 'Skracanie' : 'Szycie'} · ${type} · ${style}`
                    : 'Ogólne'
                }
                uid={uid}
                canClear={Boolean(isAdmin)}
                defaultCollapsedWhenEmpty
                textareaClassName="h-[52px]"
              />
            </div>

            {/* Pinned Calculate CTA at bottom of Form card — always visible on desktop */}
            <div className="p-3 lg:p-2.5 border-t border-slate-100 bg-slate-50/70 shrink-0 space-y-1.5">
              {formHint && (
                <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                  <span>{formHint}</span>
                </div>
              )}
              <button
                type="submit"
                className={`w-full min-h-[42px] lg:min-h-[40px] inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white rounded-lg shadow-xs transition-colors ${
                  isQuoteStale
                    ? 'bg-amber-600 hover:bg-amber-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                <Calculator className="w-4 h-4" />
                <span>
                  {isQuoteStale
                    ? 'Przelicz wycenę (zmieniono dane)'
                    : hasCalculated
                      ? 'Przelicz wycenę'
                      : 'Oblicz wycenę'}
                </span>
              </button>
            </div>
          </form>
        </section>

        {/* Column 2: Cost Breakdown (Kosztorys) — hidden on mobile before first calculation */}
        <section
          ref={quoteSectionRef}
          className={`${
            !hasCalculated ? 'hidden lg:flex' : 'flex'
          } flex-col gap-2.5 lg:h-full lg:min-h-0 scroll-mt-14`}
        >
          {/* Fabric Bolt Limit Warning on Calculated Quote */}
          {calculatedBoltWarning && (
            <div
              role="alert"
              className={`no-print rounded-xl border p-2.5 text-xs flex items-start gap-2 shrink-0 ${
                calculatedBoltWarning.severity === 'error'
                  ? 'bg-rose-50 border-rose-200 text-rose-900'
                  : 'bg-amber-50 border-amber-200 text-amber-900'
              }`}
            >
              <AlertTriangle
                className={`w-4 h-4 shrink-0 mt-0.5 ${
                  calculatedBoltWarning.severity === 'error' ? 'text-rose-600' : 'text-amber-600'
                }`}
              />
              <div className="space-y-0.5 leading-snug">
                <div className="font-semibold">{calculatedBoltWarning.title}</div>
                <div>{calculatedBoltWarning.message}</div>
              </div>
            </div>
          )}

          {/* Quote Warnings */}
          {quoteWarnings.length > 0 && (
            <div className="no-print bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-xs text-amber-900 space-y-0.5 shrink-0">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 text-amber-700" />
                Uwagi do wzorów obliczeniowych:
              </div>
              {quoteWarnings.map((w, i) => (
                <div key={i}>• {w}</div>
              ))}
            </div>
          )}

          {/* Cost Breakdown Card */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col flex-1 min-h-0 overflow-hidden">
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
                        onClick={handleRestoreCalculated}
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
                      disabled={addingToCart}
                      onClick={() => void handleAddToCart()}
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
                  {canSaveProjects && (
                    <button
                      type="button"
                      onClick={() => setSaveModalOpen(true)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                      title="Zapisz zlecenie w bazie sklepu"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Zapisz</span>
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={exportingPdf}
                    onClick={() => void handleExportPdf()}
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
                    onClick={() => {
                      const snapType = calculatedSnapshot?.type ?? type;
                      const snapStyle = calculatedSnapshot?.style ?? style;
                      const snapForm = calculatedSnapshot?.form ?? form;
                      if (!snapType || !snapStyle) return;
                      const text = buildSingleQuoteShareText({
                        storeNumer: store.numer,
                        storeName: store.nazwa,
                        orderNumber: activeOrderNumber,
                        serviceLabel: `${snapForm.tryb === 'skracanie' ? 'Skracanie' : 'Szycie'} · ${snapType} · ${snapStyle}`,
                        dimensionsSummary: buildDimensionsSummary(),
                        items: quoteItems.map((li) => ({
                          opis: li.opis,
                          iloscLabel: formatLineItemQuantity(li),
                          suma: li.suma,
                        })),
                        totalAmount,
                        pickupDate: pickupDate || undefined,
                        notes: form.uwagiKrawcowej,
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
                    <span className="hidden sm:inline">{shareDone === 'copied' ? 'Skopiowano' : 'Udostępnij'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrintA4}
                    className="min-h-[36px] inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>A4</span>
                  </button>
                </div>
              )}
            </div>

            {cartAddedBanner && (
              <div className="no-print px-3.5 py-2 bg-emerald-50 border-b border-emerald-200 flex items-center justify-between gap-2 text-xs text-emerald-950 shrink-0">
                <div className="flex items-center gap-2 min-w-0">
                  <ShoppingCart className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                  <span className="font-medium truncate">{cartAddedBanner}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setCartAddedBanner(null)}
                  className="p-1 text-emerald-700/70 hover:text-emerald-900 shrink-0"
                  aria-label="Zamknij"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {isQuoteStale && (
              <div className="no-print px-3.5 py-2 bg-amber-50 border-b border-amber-200 flex items-center justify-between gap-2 text-xs text-amber-900 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                  <span className="truncate">
                    Zmieniono dane w formularzu — przelicz wycenę, aby zaktualizować wynik.
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCalculate}
                  className="min-h-[32px] px-2.5 py-1 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-md whitespace-nowrap shrink-0 transition-colors"
                >
                  Przelicz
                </button>
              </div>
            )}

            {!hasCalculated ? (
              <div className="flex-1 min-h-[200px] flex flex-col items-center justify-center p-6 text-center space-y-2.5">
                <Sparkles className="w-8 h-8 text-emerald-600/70" />
                <div className="text-sm font-semibold text-slate-800">
                  Rozpocznij nowy projekt
                </div>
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
                      const isMissingFabric =
                        item.rowType === 'tkanina' && !calculatedSnapshot?.form.selectedFabric;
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
                                onChange={(e) => handleRowCellChange(item.id, 'cena', e.target.value)}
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
                                    onChange={(e) => handleRowCellChange(item.id, 'ilosc', e.target.value)}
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
                        const isMissingFabric =
                          item.rowType === 'tkanina' && !calculatedSnapshot?.form.selectedFabric;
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
                                onChange={(e) => handleRowCellChange(item.id, 'cena', e.target.value)}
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
                                    onChange={(e) => handleRowCellChange(item.id, 'ilosc', e.target.value)}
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
                        onClick={() => adjustOrderQuantity(-1, true)}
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
                        value={form.iloscZamowienia}
                        onChange={(e) => handleOrderQuantityInput(e.target.value, true)}
                        onBlur={() => handleOrderQuantityBlur(true)}
                        aria-label="Ilość sztuk w podsumowaniu"
                        className="w-10 h-10 sm:h-8 text-center text-xs font-mono-num font-bold text-slate-900 bg-white focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      />
                      <button
                        type="button"
                        onClick={() => adjustOrderQuantity(1, true)}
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
        </section>

        {/* Column 3: Technical SVG Visualization — hidden on mobile before first calculation */}
        <section
          className={`${!hasCalculated ? 'hidden lg:flex' : 'flex'} flex-col lg:h-full lg:min-h-0`}
        >
          <CurtainSvgPreview
            svgRef={svgRef}
            type={calculatedSnapshot?.type ?? null}
            style={calculatedSnapshot?.style ?? null}
            form={calculatedSnapshot?.form ?? form}
            ringsCount={formulaResults.ilosc_kolek}
            szelkiCount={formulaResults.ilosc_szelek}
            visible={hasCalculated && Boolean(calculatedSnapshot)}
          />
          {/* Offscreen monochrome gathered preview used solely for dual-print PDF & Cart snapshots */}
          {hasCalculated &&
            calculatedSnapshot &&
            isDualPrintCurtainConfig(
              calculatedSnapshot.type,
              calculatedSnapshot.style,
              calculatedSnapshot.form.tryb
            ) && (
              <div
                aria-hidden="true"
                className="fixed -left-[9999px] top-0 w-[480px] h-[400px] pointer-events-none opacity-0 overflow-hidden print:hidden"
              >
                <CurtainSvgPreview
                  svgRef={gatheredSvgRef}
                  type={calculatedSnapshot.type}
                  style={calculatedSnapshot.style}
                  form={calculatedSnapshot.form}
                  ringsCount={formulaResults.ilosc_kolek}
                  szelkiCount={formulaResults.ilosc_szelek}
                  viewMode="gathered"
                  bare
                  visible
                  monochrome
                />
              </div>
            )}
        </section>
      </div>

      {/* Threads Picker Modal */}
      {threadModalOpen && (
        <ThreadPickerModal
          search={threadSearch}
          onSearchChange={setThreadSearch}
          threads={filteredNici}
          selectedNici={form.selectedNici}
          loading={catalogLoading}
          onAddThread={handleAddThread}
          onUpdateThreadQty={handleUpdateThreadQty}
          onClose={() => setThreadModalOpen(false)}
        />
      )}

      {/* Save Project Modal */}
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

      {/* Camera & USB Barcode Scanner Modal */}
      {scannerOpen && (
        <BarcodeScannerModal
          onDetected={(code) => handleBarcodeScan(code, 'camera')}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
