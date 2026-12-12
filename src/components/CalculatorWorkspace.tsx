import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Check,
  FileDown,
  FolderOpen,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
  AlertCircle,
  X,
} from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  type CalculationFormula,
  type CalculatorFormState,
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
import { exportQuoteToPdf, printCurrentQuoteA4 } from '../lib/pdfExport';
import { saveProjectToStore } from '../services/firestoreService';
import { CurtainSvgPreview } from './CurtainSvgPreview';

const CURTAIN_TYPES: CurtainType[] = ['Zasłony', 'Firany'];
const CURTAIN_STYLES: CurtainStyle[] = ['Kółka', 'Żabki', 'Szelki', 'Taśma', 'Tunel'];

function parseNumericInput(raw: string): NumericFormInput {
  if (raw.trim() === '') return '';
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : '';
}

function createDefaultFormState(): CalculatorFormState {
  return {
    szerokosc: '',
    wysokosc: '',
    obszycie: '',
    obszycieGora: '',
    szerokoscSzelki: '',
    wysokoscSzelki: '',
    wysokoscTunelu: '',
    zawieszenie: 'gora',
    kryza: '',
    iloscZamowienia: '',
    selectedFabric: null,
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
  uid: string | null;
  canSaveProjects: boolean;
  onRequestLogin: () => void;
  onOpenProjects: () => void;
  loadedProject: SavedProjectRecord | null;
  onClearLoadedProject: () => void;
}

export function CalculatorWorkspace({
  store,
  products,
  globalFormulas,
  storeFormulas,
  uid,
  canSaveProjects,
  onRequestLogin,
  onOpenProjects,
  loadedProject,
  onClearLoadedProject,
}: CalculatorWorkspaceProps) {
  const [type, setType] = useState<CurtainType | null>(null);
  const [style, setStyle] = useState<CurtainStyle | null>(null);
  const [form, setForm] = useState<CalculatorFormState>(() => createDefaultFormState());
  const [formHint, setFormHint] = useState<string | null>(null);

  // Autocomplete search states
  const [fabricQuery, setFabricQuery] = useState('');
  const [fabricOpen, setFabricOpen] = useState(false);
  const [tasmaQuery, setTasmaQuery] = useState('');
  const [tasmaOpen, setTasmaOpen] = useState(false);
  const [threadSearch, setThreadSearch] = useState('');
  const [threadModalOpen, setThreadModalOpen] = useState(false);

  // Editable quote rows state
  const [quoteItems, setQuoteItems] = useState<QuoteLineItem[]>([]);
  const [editedCells, setEditedCells] = useState<Record<string, boolean>>({});
  const [quoteWarnings, setQuoteWarnings] = useState<string[]>([]);
  const [formulaResults, setFormulaResults] = useState<Record<string, number>>({});
  const [hasCalculated, setHasCalculated] = useState(false);

  // Save project modal state
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [orderNumber, setOrderNumber] = useState('');
  const [savingProject, setSavingProject] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [activeOrderNumber, setActiveOrderNumber] = useState<string | undefined>(undefined);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const skipNextAutoCalcRef = useRef(false);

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

  // Reset form completely when switching stores
  useEffect(() => {
    setType(null);
    setStyle(null);
    setForm(createDefaultFormState());
    setFabricQuery('');
    setTasmaQuery('');
    setQuoteItems([]);
    setFormulaResults({});
    setQuoteWarnings([]);
    setEditedCells({});
    setHasCalculated(false);
    setActiveOrderNumber(undefined);
    setFormHint(null);
  }, [store.id]);

  // Load saved project back into calculator when user picks one
  useEffect(() => {
    if (!loadedProject) return;
    skipNextAutoCalcRef.current = true;
    setType(loadedProject.type);
    setStyle(loadedProject.style);
    setActiveOrderNumber(loadedProject.orderNumber);
    setFormHint(null);
    const fd = loadedProject.formData || {};
    const nextForm: CalculatorFormState = {
      szerokosc: Number(fd.szerokosc) || '',
      wysokosc: Number(fd.wysokosc) || '',
      obszycie: fd.obszycie !== undefined && fd.obszycie !== '' ? Number(fd.obszycie) : '',
      obszycieGora: fd.obszycieGora !== undefined && fd.obszycieGora !== '' ? Number(fd.obszycieGora) : '',
      szerokoscSzelki: fd.szerokoscSzelki !== undefined && fd.szerokoscSzelki !== '' ? Number(fd.szerokoscSzelki) : '',
      wysokoscSzelki: fd.wysokoscSzelki !== undefined && fd.wysokoscSzelki !== '' ? Number(fd.wysokoscSzelki) : '',
      wysokoscTunelu: fd.wysokoscTunelu !== undefined && fd.wysokoscTunelu !== '' ? Number(fd.wysokoscTunelu) : '',
      zawieszenie: fd.zawieszenie === 'dol' ? 'dol' : 'gora',
      kryza: String(fd.kryza ?? ''),
      iloscZamowienia: Number(fd.iloscZamowienia) > 0 ? Number(fd.iloscZamowienia) : 1,
      selectedFabric:
        products.find((p) => p.referencja === String(fd.fabricRef || '')) || null,
      selectedKolka:
        products.find((p) => p.category === 'kolkadozaslon' && p.referencja === String(fd.kolkaRef || '')) || null,
      selectedTasmaKolka:
        products.find((p) => p.category === 'tasmykolka' && p.referencja === String(fd.tasmaKolkaRef || '')) || null,
      selectedTasmaMarszczaca:
        products.find((p) => p.category === 'tasmymarszczace' && p.referencja === String(fd.tasmaMarszczacaRef || '')) || null,
      selectedNici: Array.isArray(fd.selectedNici) ? (fd.selectedNici as SelectedThreadItem[]) : [],
    };
    setForm(nextForm);
    setFabricQuery(nextForm.selectedFabric ? `${nextForm.selectedFabric.referencja} — ${nextForm.selectedFabric.opis || ''}` : '');
    setTasmaQuery(nextForm.selectedTasmaMarszczaca ? `${nextForm.selectedTasmaMarszczaca.referencja} — ${nextForm.selectedTasmaMarszczaca.opis || ''}` : '');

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

    // Restore exact saved line items
    setQuoteItems(
      loadedProject.lineItems.map((li, idx) => ({
        id: `loaded_${idx}`,
        rowType: idx === 0 ? 'tkanina' : 'szycie',
        referencja: li.referencja,
        opis: li.opis,
        cenaJednostkowa: li.cena,
        ilosc: parseFloat(li.ilosc) || 1,
        jednostka: li.ilosc.includes('szt') ? 'szt' : 'mb',
        editableQty: true,
        suma: li.suma,
      }))
    );
    setHasCalculated(true);
    setEditedCells({});
    onClearLoadedProject();
  }, [loadedProject, products, globalFormulas, storeFormulas, onClearLoadedProject]);

  // Filtered autocompletes
  const filteredFabrics = useMemo(() => {
    const q = fabricQuery.trim().toLowerCase();
    if (!q) return fabrics.slice(0, 12);
    return fabrics
      .filter(
        (p) =>
          p.referencja.toLowerCase().includes(q) ||
          (p.opis || '').toLowerCase().includes(q) ||
          (p.ean || '').toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [fabrics, fabricQuery]);

  const filteredTasmy = useMemo(() => {
    const q = tasmaQuery.trim().toLowerCase();
    if (!q) return tasmyMarszczaceList.slice(0, 12);
    return tasmyMarszczaceList
      .filter(
        (p) =>
          p.referencja.toLowerCase().includes(q) ||
          (p.opis || '').toLowerCase().includes(q) ||
          (p.ean || '').toLowerCase().includes(q)
      )
      .slice(0, 15);
  }, [tasmyMarszczaceList, tasmaQuery]);

  const filteredNici = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    if (!q) return niciList;
    return niciList.filter(
      (n) =>
        n.referencja.toLowerCase().includes(q) ||
        (n.opis || '').toLowerCase().includes(q) ||
        (n.kolor || '').toLowerCase().includes(q) ||
        (n.ean || '').toLowerCase().includes(q)
    );
  }, [niciList, threadSearch]);

  const hasRequiredData = Boolean(
    type && style && Number(form.szerokosc) > 0 && Number(form.wysokosc) > 0
  );

  // Automatically generate Kosztorys and Wizualizacja as soon as user enters required project data
  useEffect(() => {
    if (skipNextAutoCalcRef.current) {
      skipNextAutoCalcRef.current = false;
      return;
    }
    if (!type || !style || Number(form.szerokosc) <= 0 || Number(form.wysokosc) <= 0) {
      setQuoteItems([]);
      setFormulaResults({});
      setQuoteWarnings([]);
      setEditedCells({});
      setHasCalculated(false);
      return;
    }
    const res = calculateSewingQuote({
      type,
      style,
      form,
      products,
      globalFormulas,
      storeFormulas,
    });
    setQuoteItems(res.items);
    setFormulaResults(res.formulaResults);
    setQuoteWarnings(res.warnings);
    setEditedCells({});
    setHasCalculated(true);
    setFormHint(null);
  }, [type, style, form, products, globalFormulas, storeFormulas]);

  const handleCalculate = () => {
    if (!type || !style || Number(form.szerokosc) <= 0 || Number(form.wysokosc) <= 0) {
      setFormHint('Wybierz rodzaj dekoracji, styl zawieszenia oraz wpisz szerokość i wysokość.');
      return;
    }
    setFormHint(null);
    const res = calculateSewingQuote({
      type,
      style,
      form,
      products,
      globalFormulas,
      storeFormulas,
    });
    setQuoteItems(res.items);
    setFormulaResults(res.formulaResults);
    setQuoteWarnings(res.warnings);
    setEditedCells({});
    setHasCalculated(true);
    setSaveFeedback(null);
  };

  const totalAmount = useMemo(
    () => roundCurrency(quoteItems.reduce((sum, item) => sum + item.suma, 0)),
    [quoteItems]
  );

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
    setForm((prev) => {
      const existing = prev.selectedNici.find((t) => t.referencja === prod.referencja);
      if (existing) {
        return {
          ...prev,
          selectedNici: prev.selectedNici.map((t) =>
            t.referencja === prod.referencja ? { ...t, qty: t.qty + 1 } : t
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

  const handleRemoveThread = (ref: string) => {
    setForm((prev) => ({
      ...prev,
      selectedNici: prev.selectedNici.filter((t) => t.referencja !== ref),
    }));
  };

  const handleReset = () => {
    setType(null);
    setStyle(null);
    setForm(createDefaultFormState());
    setFabricQuery('');
    setTasmaQuery('');
    setQuoteItems([]);
    setFormulaResults({});
    setQuoteWarnings([]);
    setEditedCells({});
    setHasCalculated(false);
    setActiveOrderNumber(undefined);
    setSaveFeedback(null);
    setFormHint(null);
  };

  const buildDimensionsSummary = (): string => {
    const qty = Math.max(1, Math.round(Number(form.iloscZamowienia) || 1));
    const parts = [
      `Szerokość: ${Number(form.szerokosc) || 0} cm`,
      `Wysokość: ${Number(form.wysokosc) || 0} cm`,
      `Ilość: ${qty} ${odmianaSztuka(qty)}`,
    ];
    if (type === 'Zasłony' && Number(form.obszycie) > 0) parts.push(`Obszycie dolne: ${form.obszycie} cm`);
    if (style === 'Żabki' && Number(form.obszycieGora) > 0) parts.push(`Obszycie górne: ${form.obszycieGora} cm`);
    if (style === 'Szelki') {
      parts.push(`Szelki: ${Number(form.szerokoscSzelki) || 0}×${Number(form.wysokoscSzelki) || 0} cm`);
      parts.push(`Zawieszenie: ${form.zawieszenie === 'gora' ? 'od góry' : 'od dołu'}`);
    }
    if (style === 'Taśma') {
      parts.push(`Zawieszenie: ${form.zawieszenie === 'gora' ? 'od góry' : 'od dołu'}`);
      if (form.zawieszenie === 'dol' && form.kryza) parts.push(`Kryza: ${form.kryza} cm`);
    }
    if (style === 'Tunel' && Number(form.wysokoscTunelu) > 0) parts.push(`Tunel: ${form.wysokoscTunelu} cm`);
    return parts.join(' · ');
  };

  const handleExportPdf = async () => {
    if (quoteItems.length === 0 || !type || !style) return;
    await exportQuoteToPdf({
      storeName: store.nazwa,
      storeNumer: store.numer,
      orderNumber: activeOrderNumber,
      type,
      style,
      dimensionsSummary: buildDimensionsSummary(),
      items: quoteItems,
      totalAmount,
      svgElement: svgRef.current,
    });
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uid || !canSaveProjects) {
      setSaveModalOpen(false);
      onRequestLogin();
      return;
    }
    const cleanNum = orderNumber.trim();
    if (!BLUEPRINT_LIMITS.ORDER_NUMBER_REGEX.test(cleanNum)) {
      setSaveFeedback({ kind: 'error', text: 'Numer zlecenia musi składać się dokładnie z 6 cyfr (np. 123456).' });
      return;
    }
    if (quoteItems.length === 0 || !type || !style) {
      setSaveFeedback({ kind: 'error', text: 'Najpierw wpisz dane projektu, aby wygenerować wycenę.' });
      return;
    }

    setSavingProject(true);
    setSaveFeedback(null);
    try {
      await saveProjectToStore({
        storeId: store.id,
        storeName: `${store.numer} ${store.nazwa}`,
        orderNumber: cleanNum,
        type,
        style,
        formData: {
          szerokosc: Number(form.szerokosc) || 0,
          wysokosc: Number(form.wysokosc) || 0,
          obszycie: Number(form.obszycie) || 0,
          obszycieGora: Number(form.obszycieGora) || 0,
          szerokoscSzelki: Number(form.szerokoscSzelki) || 0,
          wysokoscSzelki: Number(form.wysokoscSzelki) || 0,
          wysokoscTunelu: Number(form.wysokoscTunelu) || 0,
          zawieszenie: form.zawieszenie,
          kryza: form.kryza,
          iloscZamowienia: Math.max(1, Math.round(Number(form.iloscZamowienia) || 1)),
          fabricRef: form.selectedFabric?.referencja || '',
          kolkaRef: form.selectedKolka?.referencja || '',
          tasmaKolkaRef: form.selectedTasmaKolka?.referencja || '',
          tasmaMarszczacaRef: form.selectedTasmaMarszczaca?.referencja || '',
          selectedNici: form.selectedNici,
        },
        lineItems: quoteItems.map((item) => ({
          referencja: item.referencja,
          opis: item.opis,
          cena: item.cenaJednostkowa,
          ilosc: formatLineItemQuantity(item),
          suma: item.suma,
        })),
        totalAmount,
        uid,
      });
      setActiveOrderNumber(cleanNum);
      setOrderNumber('');
      setSaveModalOpen(false);
      setSaveFeedback({ kind: 'success', text: `Zlecenie nr ${cleanNum} zostało zapisane w bazie sklepu.` });
    } catch (err) {
      setSaveFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się zapisać projektu.',
      });
    } finally {
      setSavingProject(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 lg:h-full lg:min-h-0 print:block print:h-auto">
      {/* Compact single-row header bar */}
      <div className="no-print flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight whitespace-nowrap">
            Kalkulator szycia
          </h1>
          <span className="hidden sm:inline text-xs text-slate-500 truncate">
            Sklep {store.numer} {store.nazwa} · Dobierz typ dekoracji, wymiary oraz materiały
          </span>
        </div>
        <div className="flex items-center gap-2">
          {canSaveProjects && (
            <button
              type="button"
              onClick={onOpenProjects}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5 text-slate-500" />
              <span>Zapisane projekty</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
            <span>Wyczyść</span>
          </button>
        </div>
      </div>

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
            className="p-0.5 hover:opacity-70"
            aria-label="Zamknij komunikat"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Printable Header (A4 only) */}
      <div className="hidden print:block border-b border-slate-300 pb-3 mb-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold">SZYCIE+ — Zlecenie Usługi Szycia</h2>
            <p className="text-xs text-slate-600">
              Sklep {store.numer} {store.nazwa} · Data: {new Date().toLocaleDateString('pl-PL')}
            </p>
          </div>
          {activeOrderNumber && (
            <div className="text-sm font-mono-num font-bold">
              Nr zlecenia: {activeOrderNumber}
            </div>
          )}
        </div>
        <p className="text-xs mt-1">{buildDimensionsSummary()}</p>
      </div>

      {/* Main 3-column single-screen desktop cockpit (Form + Kosztorys + Wizualizacja SVG) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(285px,1fr)_minmax(365px,1.25fr)_minmax(265px,1.05fr)] gap-3.5 lg:flex-1 lg:min-h-0 items-stretch print:block">
        {/* Column 1: Configuration Form */}
        <section className="no-print bg-white border border-slate-200 rounded-xl shadow-xs flex flex-col lg:h-full lg:min-h-0 overflow-hidden">
          <div className="p-4 space-y-3.5 flex-1 overflow-y-auto min-h-0">
          {/* Type & Style Segmented Selectors */}
          <div className="space-y-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Rodzaj dekoracji
              </label>
              <div className="grid grid-cols-2 gap-2">
                {CURTAIN_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setType(t);
                      setForm((prev) => ({ ...prev, selectedFabric: null }));
                      setFabricQuery('');
                    }}
                    className={`px-3 py-2 text-sm font-semibold rounded-lg border transition-colors ${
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

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Styl zawieszenia
              </label>
              <div className="grid grid-cols-5 gap-1.5">
                {CURTAIN_STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStyle(s)}
                    className={`px-1.5 py-2 text-xs sm:text-[13px] font-semibold rounded-lg border transition-colors whitespace-nowrap ${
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
          </div>

          <hr className="border-slate-100" />

          {/* Fabric Autocomplete */}
          <div className="relative">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              {type === 'Firany'
                ? 'Firana z katalogu'
                : type === 'Zasłony'
                  ? 'Tkanina zasłonowa'
                  : 'Tkanina / firana z katalogu'}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={fabricQuery}
                onFocus={() => setFabricOpen(true)}
                onBlur={() => setTimeout(() => setFabricOpen(false), 180)}
                onChange={(e) => {
                  setFabricQuery(e.target.value);
                  setFabricOpen(true);
                }}
                placeholder="Referencja, EAN lub nazwa tkaniny..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>
            {fabricOpen && (
              <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-60 overflow-y-auto">
                {filteredFabrics.length === 0 ? (
                  <div className="px-3 py-2.5 text-xs text-slate-500">
                    Brak pasujących produktów{type ? ` w kategorii ${type}` : ''}. Dodaj je w panelu sklepu.
                  </div>
                ) : (
                  filteredFabrics.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onMouseDown={() => {
                        const resolvedType: CurtainType =
                          p.category === 'firany' ? 'Firany' : 'Zasłony';
                        if (!type) {
                          setType(resolvedType);
                        }
                        setForm((prev) => ({
                          ...prev,
                          selectedFabric: p,
                          szerokosc:
                            resolvedType === 'Zasłony' && p.rozmiar && Number(p.rozmiar) > 0
                              ? Number(p.rozmiar)
                              : prev.szerokosc,
                        }));
                        setFabricQuery(`${p.referencja} — ${p.opis || ''}`);
                        setFabricOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b border-slate-100 last:border-0 flex items-center justify-between gap-2"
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
            {form.selectedFabric && (
              <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded-md border border-slate-200">
                <span className="truncate">
                  Wybrano: <strong>{form.selectedFabric.referencja}</strong> ({formatPln(form.selectedFabric.cena)}/mb)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({ ...prev, selectedFabric: null }));
                    setFabricQuery('');
                  }}
                  className="text-slate-400 hover:text-rose-600 ml-2"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>

          {/* Core Dimensions */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Szerokość (cm)
              </label>
              <input
                type="number"
                min={10}
                max={2000}
                step="1"
                value={form.szerokosc}
                placeholder="np. 140"
                onChange={(e) => setForm((p) => ({ ...p, szerokosc: parseNumericInput(e.target.value) }))}
                className="w-full px-2.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Wysokość (cm)
              </label>
              <input
                type="number"
                min={10}
                max={1000}
                step="1"
                value={form.wysokosc}
                placeholder="np. 250"
                onChange={(e) => setForm((p) => ({ ...p, wysokosc: parseNumericInput(e.target.value) }))}
                className="w-full px-2.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Ilość (szt.)
              </label>
              <input
                type="number"
                min={1}
                max={50}
                step="1"
                value={form.iloscZamowienia}
                placeholder="1"
                onChange={(e) =>
                  setForm((p) => ({ ...p, iloscZamowienia: parseNumericInput(e.target.value) }))
                }
                className="w-full px-2.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
            </div>

            {type === 'Zasłony' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Obszycie (cm)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step="0.5"
                  value={form.obszycie}
                  placeholder="np. 5"
                  onChange={(e) => setForm((p) => ({ ...p, obszycie: parseNumericInput(e.target.value) }))}
                  className="w-full px-2.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            )}

            {style === 'Żabki' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Obsz. góra (cm)
                </label>
                <input
                  type="number"
                  min={0}
                  max={30}
                  step="0.5"
                  value={form.obszycieGora}
                  placeholder="np. 5"
                  onChange={(e) => setForm((p) => ({ ...p, obszycieGora: parseNumericInput(e.target.value) }))}
                  className="w-full px-2.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            )}

            {style === 'Tunel' && (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Tunel (cm)
                </label>
                <input
                  type="number"
                  min={2}
                  max={30}
                  step="0.5"
                  value={form.wysokoscTunelu}
                  placeholder="np. 8"
                  onChange={(e) => setForm((p) => ({ ...p, wysokoscTunelu: parseNumericInput(e.target.value) }))}
                  className="w-full px-2.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>
            )}

            {style === 'Szelki' && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Szer. szelki
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={form.szerokoscSzelki}
                    placeholder="np. 8"
                    onChange={(e) => setForm((p) => ({ ...p, szerokoscSzelki: parseNumericInput(e.target.value) }))}
                    className="w-full px-2.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Wys. szelki
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={30}
                    value={form.wysokoscSzelki}
                    placeholder="np. 10"
                    onChange={(e) => setForm((p) => ({ ...p, wysokoscSzelki: parseNumericInput(e.target.value) }))}
                    className="w-full px-2.5 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              </>
            )}
          </div>

          {/* Style-specific accessories */}
          {(style === 'Szelki' || style === 'Taśma') && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Sposób pomiaru wysokości
                </label>
                <select
                  value={form.zawieszenie}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, zawieszenie: e.target.value === 'dol' ? 'dol' : 'gora' }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
              {style === 'Taśma' && form.zawieszenie === 'dol' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Kryza (cm, opcjonalnie)
                  </label>
                  <input
                    type="text"
                    value={form.kryza}
                    onChange={(e) => setForm((p) => ({ ...p, kryza: e.target.value.slice(0, 12) }))}
                    placeholder="np. 2"
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
              )}
            </div>
          )}

          {style === 'Kółka' && (
            <div className="space-y-2.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Kółka do zasłon
                </label>
                <select
                  value={form.selectedKolka?.id || ''}
                  onChange={(e) => {
                    const found = kolkaList.find((k) => k.id === e.target.value) || null;
                    setForm((p) => ({ ...p, selectedKolka: found }));
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">— Wybierz kółka —</option>
                  {kolkaList.map((k) => (
                    <option key={k.id} value={k.id}>
                      {k.referencja} · {k.opis || k.kolor} ({k.ilosc || 8} szt. / {formatPln(k.cena)})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Taśma usztywniająca do kółek
                </label>
                <select
                  value={form.selectedTasmaKolka?.id || ''}
                  onChange={(e) => {
                    const found = tasmyKolkaList.find((t) => t.id === e.target.value) || null;
                    setForm((p) => ({ ...p, selectedTasmaKolka: found }));
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">— Wybierz taśmę do kółek —</option>
                  {tasmyKolkaList.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.referencja} · {t.opis} ({formatPln(t.cena)}/mb)
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {style === 'Taśma' && (
            <div className="relative">
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Taśma marszcząca
              </label>
              <input
                type="text"
                value={tasmaQuery}
                onFocus={() => setTasmaOpen(true)}
                onBlur={() => setTimeout(() => setTasmaOpen(false), 180)}
                onChange={(e) => {
                  setTasmaQuery(e.target.value);
                  setTasmaOpen(true);
                }}
                placeholder="Wyszukaj taśmę marszczącą po ref. lub nazwie..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              {tasmaOpen && (
                <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-52 overflow-y-auto">
                  {filteredTasmy.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onMouseDown={() => {
                        setForm((p) => ({ ...p, selectedTasmaMarszczaca: t }));
                        setTasmaQuery(`${t.referencja} — ${t.opis || ''}`);
                        setTasmaOpen(false);
                      }}
                      className="w-full text-left px-3 py-2 hover:bg-emerald-50 border-b border-slate-100 last:border-0 flex items-center justify-between gap-2"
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
                  ))}
                </div>
              )}
              {form.selectedTasmaMarszczaca && (
                <div className="mt-1 text-xs text-slate-500">
                  Aktywna: <strong>{form.selectedTasmaMarszczaca.referencja}</strong> · szer.{' '}
                  {form.selectedTasmaMarszczaca.rozmiar || '5'} cm · marszczenie 1:
                  {form.selectedTasmaMarszczaca.marszczenie || 2}
                </div>
              )}
            </div>
          )}

          {/* Optional Threads (Nici) */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Nici (opcjonalnie)
              </span>
              <button
                type="button"
                onClick={() => setThreadModalOpen(true)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
              >
                <Plus className="w-3.5 h-3.5" />
                Dodaj nici
              </button>
            </div>
            {form.selectedNici.length > 0 && (
              <div className="space-y-1.5">
                {form.selectedNici.map((t) => (
                  <div
                    key={t.referencja}
                    className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-mono-num font-semibold text-slate-800">{t.referencja}</span>{' '}
                      <span className="text-slate-600 truncate">{t.opis}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={t.qty}
                        onChange={(e) => {
                          const q = Math.max(1, Number(e.target.value) || 1);
                          setForm((prev) => ({
                            ...prev,
                            selectedNici: prev.selectedNici.map((x) =>
                              x.referencja === t.referencja ? { ...x, qty: q } : x
                            ),
                          }));
                        }}
                        className="w-12 px-1.5 py-0.5 text-center font-mono-num border border-slate-300 rounded bg-white"
                      />
                      <span className="font-mono-num text-slate-700">{formatPln(t.cena * t.qty)}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveThread(t.referencja)}
                        className="text-slate-400 hover:text-rose-600"
                        aria-label="Usuń nici"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          </div>

          {/* Pinned Calculate CTA at bottom of Form card */}
          <div className="p-3.5 border-t border-slate-100 bg-slate-50/70 shrink-0 space-y-2">
            {formHint && (
              <div className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                {formHint}
              </div>
            )}
            <button
              type="button"
              onClick={handleCalculate}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg shadow-xs transition-colors"
            >
              <Calculator className="w-4 h-4" />
              <span>{hasRequiredData ? 'Przelicz wycenę' : 'Oblicz wycenę'}</span>
            </button>
          </div>
        </section>

        {/* Column 2: Cost Breakdown Table (Kosztorys) */}
        <section className="flex flex-col gap-2.5 lg:h-full lg:min-h-0">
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
                <p className="text-xs text-slate-500 truncate">
                  Kliknij cenę lub ilość, aby ręcznie skorygować
                </p>
              </div>
              {hasCalculated && quoteItems.length > 0 && (
                <div className="no-print flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => (canSaveProjects ? setSaveModalOpen(true) : onRequestLogin())}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
                    title={
                      canSaveProjects
                        ? 'Zapisz zlecenie w bazie sklepu'
                        : 'Zaloguj się na konto sklepu, aby zapisać zlecenie w bazie'
                    }
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{canSaveProjects ? 'Zapisz' : 'Zaloguj'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleExportPdf()}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <FileDown className="w-3.5 h-3.5" />
                    <span>PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={printCurrentQuoteA4}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>A4</span>
                  </button>
                </div>
              )}
            </div>

            {!hasCalculated ? (
              <div className="flex-1 min-h-[200px] flex flex-col items-center justify-center p-6 text-center space-y-2.5">
                <Sparkles className="w-8 h-8 text-emerald-600/70" />
                <div className="text-sm font-semibold text-slate-800">
                  Rozpocznij nowy projekt
                </div>
                <p className="text-xs sm:text-sm text-slate-500 max-w-xs">
                  Wybierz rodzaj dekoracji, styl zawieszenia i wpisz wymiary w formularzu — kosztorys oraz wizualizacja pojawią się automatycznie.
                </p>
              </div>
            ) : (
              <>
                <div className="flex-1 overflow-auto min-h-0">
                  <table className="w-full text-left border-collapse text-[13px]">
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
                        return (
                          <tr key={item.id} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3 font-mono-num text-xs text-slate-600 whitespace-nowrap">
                              {item.referencja}
                            </td>
                            <td className="py-2 px-2.5 text-slate-900 font-medium leading-snug">
                              {item.opis}
                            </td>
                            <td className="py-1.5 px-2 text-right whitespace-nowrap">
                              <input
                                type="number"
                                step="0.01"
                                min={0}
                                value={item.cenaJednostkowa}
                                onChange={(e) => handleRowCellChange(item.id, 'cena', e.target.value)}
                                className={`w-[74px] text-right font-mono-num text-[13px] px-1.5 py-1 rounded border transition-colors ${
                                  priceEdited
                                    ? 'bg-amber-100 border-amber-400 text-slate-900 font-semibold'
                                    : 'bg-transparent border-transparent hover:border-slate-300 focus:bg-white focus:border-emerald-600'
                                }`}
                              />
                            </td>
                            <td className="py-1.5 px-2 text-right whitespace-nowrap">
                              {item.editableQty ? (
                                <div className="inline-flex items-center gap-1 justify-end">
                                  <input
                                    type="number"
                                    step={item.jednostka === 'mb' ? '0.01' : '1'}
                                    min={0}
                                    value={item.ilosc}
                                    onChange={(e) => handleRowCellChange(item.id, 'ilosc', e.target.value)}
                                    className={`w-16 text-right font-mono-num text-[13px] px-1.5 py-1 rounded border transition-colors ${
                                      qtyEdited
                                        ? 'bg-amber-100 border-amber-400 text-slate-900 font-semibold'
                                        : 'bg-transparent border-transparent hover:border-slate-300 focus:bg-white focus:border-emerald-600'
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
                <div className="bg-slate-50 border-t-2 border-slate-200 px-4 py-3 flex items-center justify-between shrink-0">
                  <span className="text-xs sm:text-sm font-bold uppercase tracking-wide text-slate-700">
                    Suma całkowita
                  </span>
                  <span className="text-xl font-mono-num font-bold text-emerald-700 whitespace-nowrap">
                    {formatPln(totalAmount)}
                  </span>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Column 3: Technical SVG Visualization */}
        <section className="lg:h-full lg:min-h-0">
          <CurtainSvgPreview
            svgRef={svgRef}
            type={type}
            style={style}
            form={form}
            ringsCount={formulaResults.ilosc_kolek}
            szelkiCount={formulaResults.ilosc_szelek}
          />
        </section>
      </div>

      {/* Threads Picker Modal */}
      {threadModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-lg max-h-[80vh] flex flex-col">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Wybierz nici z katalogu</h3>
              <button
                type="button"
                onClick={() => setThreadModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 border-b border-slate-100">
              <input
                type="text"
                value={threadSearch}
                onChange={(e) => setThreadSearch(e.target.value)}
                placeholder="Szukaj po numerze ref., kolorze lub opisie..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                autoFocus
              />
            </div>
            <div className="overflow-y-auto divide-y divide-slate-100 flex-1">
              {filteredNici.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-500">
                  Brak nici w katalogu sklepu.
                </div>
              ) : (
                filteredNici.map((n) => (
                  <div
                    key={n.id}
                    className="px-5 py-3 flex items-center justify-between gap-3 hover:bg-slate-50"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-mono-num font-semibold text-slate-900">
                        {n.referencja} {n.kolor ? `· ${n.kolor}` : ''}
                      </div>
                      <div className="text-xs text-slate-600 truncate">{n.opis}</div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-xs font-mono-num font-semibold text-slate-800">
                        {formatPln(n.cena)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAddThread(n)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Dodaj
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="px-5 py-3 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setThreadModalOpen(false)}
                className="px-4 py-1.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
              >
                Gotowe
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save Project Modal */}
      {saveModalOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={(e) => void handleSaveProject(e)}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Zapisz zlecenie w bazie sklepu
              </h3>
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Podaj 6-cyfrowy numer zlecenia (np. z systemu sklepowego). Zlecenie zostanie zapisane w bezpiecznym formacie JSON w chmurze Firebase.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Numer zlecenia (dokładnie 6 cyfr)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                pattern="[0-9]{6}"
                required
                value={orderNumber}
                onChange={(e) => setOrderNumber(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="np. 482910"
                className="w-full px-3 py-2.5 text-base font-mono-num tracking-widest border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                autoFocus
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSaveModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Anuluj
              </button>
              <button
                type="submit"
                disabled={savingProject || orderNumber.length !== 6}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg"
              >
                <Check className="w-4 h-4" />
                <span>{savingProject ? 'Zapisywanie...' : 'Zapisz zlecenie'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
