import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Database,
  Download,
  FileUp,
  Plus,
  RefreshCw,
  ScanBarcode,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  CATEGORY_META,
  type CalculationFormula,
  type ProductCategory,
  type StoreProduct,
  type StoreRecord,
} from '../types/domain';
import { downloadCatalogCsv } from '../lib/csvExport';
import { evaluateStoreReadiness } from '../lib/storeReadiness';
import {
  batchImportCsvProducts,
  createStoreProduct,
  deleteStoreProduct,
  seedReadyMadeProductsForStore,
  seedStoreCatalogAdmin,
  updateStoreProduct,
} from '../services/firestoreService';
import type { SeedProduct } from '../data/seedData';
import { parseStoreReportCsv } from '../lib/csvParser';
import { filterAndRankProducts } from '../lib/productSearch';
import { findProductByBarcode, playScanBeep } from '../lib/barcodeLookup';
import { useUsbBarcodeScanner } from '../hooks/useUsbBarcodeScanner';
import { BarcodeScannerModal } from './BarcodeScannerModal';

const CATEGORIES: ProductCategory[] = [
  'zaslony',
  'firany',
  'zaslonygotowe',
  'firanygotowe',
  'tasmymarszczace',
  'kolkadozaslon',
  'tasmykolka',
  'nici',
  'opcjeceny',
];

interface EditableCellProps {
  value: string | number;
  type?: 'text' | 'number';
  step?: string;
  min?: number;
  disabled?: boolean;
  title?: string;
  className: string;
  onCommit: (rawValue: string) => Promise<boolean>;
}

function EditableCell({
  value,
  type = 'text',
  step,
  min,
  disabled,
  title,
  className,
  onCommit,
}: EditableCellProps) {
  const stringValue = String(value ?? '');
  const [draft, setDraft] = useState(stringValue);
  const [cellState, setCellState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setDraft(stringValue);
  }, [stringValue]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleBlur = async () => {
    if (disabled) return;
    if (draft === stringValue) return;
    setCellState('saving');
    const ok = await onCommit(draft);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    if (!ok) {
      // Revert visual draft if Firestore rejected the update
      setDraft(stringValue);
      setCellState('error');
      timerRef.current = window.setTimeout(() => setCellState('idle'), 2600);
    } else {
      setCellState('saved');
      timerRef.current = window.setTimeout(() => setCellState('idle'), 1500);
    }
  };

  const stateBorderClass =
    cellState === 'saving'
      ? 'ring-2 ring-sky-300 border-sky-400'
      : cellState === 'saved'
        ? 'ring-2 ring-emerald-300 border-emerald-500 bg-emerald-50/40'
        : cellState === 'error'
          ? 'ring-2 ring-rose-300 border-rose-500 bg-rose-50/40'
          : '';

  return (
    <input
      type={type}
      step={step}
      min={min}
      value={draft}
      disabled={disabled}
      title={
        cellState === 'error'
          ? 'Nie udało się zapisać zmiany — przywrócono poprzednią wartość'
          : cellState === 'saved'
            ? 'Zapisano w bazie'
            : title
      }
      onChange={(e) => {
        setDraft(e.target.value);
        if (cellState !== 'idle') setCellState('idle');
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.currentTarget.blur();
        } else if (e.key === 'Escape') {
          setDraft(stringValue);
          setCellState('idle');
          e.currentTarget.blur();
        }
      }}
      onBlur={() => void handleBlur()}
      className={`${className} ${stateBorderClass}`}
    />
  );
}

interface ProductCatalogPanelProps {
  store: StoreRecord;
  products: StoreProduct[];
  globalFormulas?: CalculationFormula[];
  storeFormulas?: CalculationFormula[];
  uid: string;
  isAdmin: boolean;
  canEdit: boolean;
  onRefreshProducts: () => Promise<void>;
}

export function ProductCatalogPanel({
  store,
  products,
  globalFormulas = [],
  storeFormulas = [],
  uid,
  isAdmin,
  canEdit,
  onRefreshProducts,
}: ProductCatalogPanelProps) {
  const [activeCategory, setActiveCategory] = useState<ProductCategory>('zaslony');
  const readiness = useMemo(
    () => evaluateStoreReadiness(products, globalFormulas, storeFormulas),
    [globalFormulas, products, storeFormulas]
  );
  const [search, setSearch] = useState('');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Add Product modal state
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newProd, setNewProd] = useState({
    referencja: '',
    ean: '',
    opis: '',
    nazwa: '',
    cena: '0',
    rozmiar: '',
    ilosc: '8',
    kolor: '',
    marszczenie: '2',
  });
  const [creating, setCreating] = useState(false);

  // CSV Import & refresh state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importingCsv, setImportingCsv] = useState(false);
  const [seedingCatalog, setSeedingCatalog] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const handleCatalogBarcodeScan = (rawCode: string, source: 'camera' | 'usb') => {
    setScannerOpen(false);
    const match = findProductByBarcode(products, rawCode);
    if (!match) {
      if (source === 'usb') playScanBeep('error');
      setSearch(rawCode);
      setFeedback({
        kind: 'error',
        text: `Nie znaleziono produktu o kodzie „${rawCode}” w katalogu sklepu ${store.numer}.`,
      });
      return;
    }
    if (source === 'usb') playScanBeep('success');
    setActiveCategory(match.product.category);
    setSearch(match.product.referencja);
    setFeedback({
      kind: 'success',
      text: `Znaleziono w kategorii „${CATEGORY_META[match.product.category].label}”: ${match.product.referencja} — ${match.product.opis || match.product.nazwa || ''}`,
    });
  };

  useUsbBarcodeScanner({
    enabled: !addModalOpen && !scannerOpen,
    onScan: (code) => handleCatalogBarcodeScan(code, 'usb'),
  });

  // Defensive reset whenever store changes
  useEffect(() => {
    setSearch('');
    setConfirmDeleteId(null);
    setFeedback(null);
    setAddModalOpen(false);
  }, [store.id]);

  useEffect(() => {
    if (!addModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !creating) setAddModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addModalOpen, creating]);

  const categoryCounts = useMemo(() => {
    const counts: Record<ProductCategory, number> = {
      zaslony: 0,
      firany: 0,
      zaslonygotowe: 0,
      firanygotowe: 0,
      tasmymarszczace: 0,
      kolkadozaslon: 0,
      tasmykolka: 0,
      nici: 0,
      opcjeceny: 0,
    };
    for (const p of products) {
      if (p.category in counts) counts[p.category]++;
    }
    return counts;
  }, [products]);

  const [readyMadeSeed, setReadyMadeSeed] = useState<SeedProduct[] | null>(null);

  useEffect(() => {
    if (
      (activeCategory !== 'zaslonygotowe' && activeCategory !== 'firanygotowe') ||
      readyMadeSeed !== null
    ) {
      return;
    }
    let cancelled = false;
    void import('../data/readyMadeSeed').then(({ SEED_READY_MADE_PRODUCTS }) => {
      if (!cancelled) {
        setReadyMadeSeed(SEED_READY_MADE_PRODUCTS);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeCategory, readyMadeSeed]);

  const missingReadyMadeCount = useMemo(() => {
    if (
      (activeCategory !== 'zaslonygotowe' && activeCategory !== 'firanygotowe') ||
      !readyMadeSeed
    ) {
      return 0;
    }
    const existingRefs = new Set(
      products
        .filter((p) => p.category === activeCategory)
        .map((p) => p.referencja.trim().toLowerCase())
    );
    return readyMadeSeed.filter(
      (item) => item.category === activeCategory && !existingRefs.has(item.referencja.trim().toLowerCase())
    ).length;
  }, [products, activeCategory, readyMadeSeed]);

  const filteredProducts = useMemo(() => {
    const categoryItems = products.filter((p) => p.category === activeCategory);
    return filterAndRankProducts(categoryItems, search, { sortByReference: true });
  }, [products, activeCategory, search]);

  const handleFieldBlur = async (
    product: StoreProduct,
    field: 'referencja' | 'ean' | 'opis' | 'nazwa' | 'cena' | 'rozmiar' | 'ilosc' | 'kolor' | 'marszczenie',
    rawValue: string
  ): Promise<boolean> => {
    if (!canEdit) return false;
    if (product.storeId && product.storeId !== store.id) {
      setFeedback({
        kind: 'error',
        text: 'Produkt należy do innego sklepu. Odśwież listę przed edycją.',
      });
      return false;
    }
    if (product.category === 'opcjeceny' && field === 'nazwa' && !isAdmin) return false;

    const currentVal = product[field];
    const isNumeric = field === 'cena' || field === 'ilosc' || field === 'marszczenie';
    const nextVal = isNumeric ? parseFloat(rawValue.replace(',', '.')) || 0 : rawValue.trim();

    // Skip no-op writes to conserve Firestore quota
    if (isNumeric) {
      if (Number(currentVal ?? 0) === nextVal) return true;
    } else if (String(currentVal ?? '').trim() === nextVal) {
      return true;
    }

    setSavingId(product.id);
    setFeedback(null);
    try {
      await updateStoreProduct({
        storeId: store.id,
        productId: product.id,
        category: product.category,
        uid,
        isAdmin,
        updates: { [field]: nextVal },
      });
      await onRefreshProducts();
      return true;
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się zapisać zmiany.',
      });
      return false;
    } finally {
      setSavingId(null);
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setFeedback(null);
    try {
      await onRefreshProducts();
      setFeedback({ kind: 'success', text: `Odświeżono katalog sklepu ${store.numer} z bazy danych.` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się odświeżyć katalogu.',
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setCreating(true);
    setFeedback(null);
    try {
      const payload: Parameters<typeof createStoreProduct>[0]['data'] = {
        referencja: newProd.referencja.trim(),
        cena: parseFloat(newProd.cena.replace(',', '.')) || 0,
      };
      if (activeCategory === 'opcjeceny') {
        payload.nazwa = newProd.nazwa.trim();
      } else {
        if (newProd.ean.trim()) payload.ean = newProd.ean.trim();
        if (newProd.opis.trim()) payload.opis = newProd.opis.trim();
      }
      if (
        activeCategory === 'zaslony' ||
        activeCategory === 'firany' ||
        activeCategory === 'zaslonygotowe' ||
        activeCategory === 'firanygotowe' ||
        activeCategory === 'tasmykolka' ||
        activeCategory === 'tasmymarszczace'
      ) {
        if (newProd.rozmiar.trim()) payload.rozmiar = newProd.rozmiar.trim();
      }
      if (activeCategory === 'tasmymarszczace') {
        payload.marszczenie = parseFloat(newProd.marszczenie.replace(',', '.')) || 2;
      }
      if (activeCategory === 'kolkadozaslon') {
        payload.ilosc = parseInt(newProd.ilosc, 10) || 8;
        if (newProd.kolor.trim()) payload.kolor = newProd.kolor.trim();
      }
      if (activeCategory === 'nici' && newProd.kolor.trim()) {
        payload.kolor = newProd.kolor.trim();
      }

      await createStoreProduct({
        storeId: store.id,
        category: activeCategory,
        uid,
        data: payload,
      });
      setAddModalOpen(false);
      setNewProd({
        referencja: '',
        ean: '',
        opis: '',
        nazwa: '',
        cena: '0',
        rozmiar: '',
        ilosc: '8',
        kolor: '',
        marszczenie: '2',
      });
      await onRefreshProducts();
      setFeedback({ kind: 'success', text: 'Dodano nową pozycję do katalogu sklepu.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Błąd dodawania pozycji.',
      });
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      await deleteStoreProduct(store.id, productId);
      setConfirmDeleteId(null);
      await onRefreshProducts();
      setFeedback({ kind: 'success', text: 'Usunięto pozycję z katalogu.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Błąd usuwania pozycji.',
      });
    }
  };

  const handleCsvFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    setImportingCsv(true);
    setFeedback(null);
    try {
      if (file.size > 5 * 1024 * 1024) {
        setFeedback({
          kind: 'error',
          text: 'Plik CSV jest zbyt duży (maksymalnie 5 MB). Podziel go na mniejsze pliki.',
        });
        return;
      }
      const text = await file.text();
      const { items, skipped } = parseStoreReportCsv(text, activeCategory);
      if (items.length === 0) {
        setFeedback({ kind: 'error', text: 'Plik CSV nie zawiera żadnych poprawnych pozycji.' });
        return;
      }
      const res = await batchImportCsvProducts({
        storeId: store.id,
        category: activeCategory,
        uid,
        existingProducts: products,
        parsedItems: items,
      });
      await onRefreshProducts();
      setFeedback({
        kind: 'success',
        text: `Import CSV zakończony: dodano ${res.inserted}, zaktualizowano ${res.updated}${skipped ? `, pominięto ${skipped}` : ''}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się zaimportować pliku CSV.',
      });
    } finally {
      setImportingCsv(false);
    }
  };

  const handleSeedCatalog = async () => {
    setSeedingCatalog(true);
    setFeedback(null);
    try {
      const count = await seedStoreCatalogAdmin(store.id, uid);
      await onRefreshProducts();
      setFeedback({
        kind: 'success',
        text:
          count > 0
            ? `Załadowano ${count} pozycji startowych (tkaniny, taśmy, kółka, nici i cennik usług) do sklepu ${store.numer}.`
            : 'Katalog startowy jest już w całości obecny w tym sklepie.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Błąd ładowania katalogu startowego.',
      });
    } finally {
      setSeedingCatalog(false);
    }
  };

  const handleSeedReadyMade = async () => {
    if (activeCategory !== 'zaslonygotowe' && activeCategory !== 'firanygotowe') return;
    setSeedingCatalog(true);
    setFeedback(null);
    try {
      const res = await seedReadyMadeProductsForStore({
        storeId: store.id,
        uid,
        existingProducts: products,
        category: activeCategory,
      });
      await onRefreshProducts();
      setFeedback({
        kind: 'success',
        text:
          res.inserted > 0
            ? `Załadowano ${res.inserted} pozycji do kategorii „${CATEGORY_META[activeCategory].label}” w bazie sklepu ${store.numer}.`
            : `Wszystkie gotowce z listy „${CATEGORY_META[activeCategory].label}” są już w bazie tego sklepu.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Błąd ładowania bazy gotowców.',
      });
    } finally {
      setSeedingCatalog(false);
    }
  };

  const meta = CATEGORY_META[activeCategory];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Katalog produktów i cennik
          </h1>
          <p className="text-sm text-slate-500">
            Sklep {store.numer} {store.nazwa} · Edycja na żywo po wyjściu z komórki
          </p>
        </div>
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleManualRefresh()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
              title="Pobierz najnowsze ceny bezpośrednio z bazy danych"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${refreshing ? 'animate-spin' : ''}`} />
              <span>{refreshing ? 'Odświeżanie...' : 'Odśwież z bazy'}</span>
            </button>
            {products.length === 0 && (
              <button
                type="button"
                disabled={seedingCatalog}
                onClick={() => void handleSeedCatalog()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
              >
                <Database className="w-4 h-4" />
                <span>{seedingCatalog ? 'Ładowanie...' : 'Załaduj przykładowy katalog'}</span>
              </button>
            )}
            {missingReadyMadeCount > 0 &&
              (activeCategory === 'zaslonygotowe' || activeCategory === 'firanygotowe') && (
                <button
                  type="button"
                  disabled={seedingCatalog}
                  onClick={() => void handleSeedReadyMade()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Database className="w-4 h-4" />
                  <span>
                    {seedingCatalog
                      ? 'Zapisywanie do bazy...'
                      : `Załaduj bazę gotowców (+${missingReadyMadeCount})`}
                  </span>
                </button>
              )}
            {meta.supportsCsv && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => void handleCsvFileChange(e)}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={importingCsv}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  <FileUp className="w-4 h-4 text-slate-500" />
                  <span>{importingCsv ? 'Importowanie...' : 'Importuj raport CSV'}</span>
                </button>
              </>
            )}
            {products.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const count = downloadCatalogCsv(products, store.numer, activeCategory);
                  setFeedback({
                    kind: 'success',
                    text: `Wyeksportowano ${count} pozycji kategorii „${meta.label}” do pliku CSV (kopia zapasowa).`,
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg transition-colors whitespace-nowrap"
                title="Pobierz kopię zapasową aktywnej kategorii w formacie CSV (Excel)"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>Eksport CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Dodaj pozycję</span>
            </button>
          </div>
        )}
      </div>

      {/* Store Readiness Banner */}
      {readiness.issues.length > 0 && (
        <div
          className={`rounded-xl border px-4 py-3 flex flex-wrap items-start justify-between gap-3 ${
            readiness.status === 'missing'
              ? 'bg-rose-50 border-rose-200 text-rose-950'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                readiness.status === 'missing' ? 'text-rose-600' : 'text-amber-600'
              }`}
            />
            <div className="space-y-1 text-xs min-w-0">
              <div className="font-bold">
                {readiness.status === 'missing'
                  ? 'Uwaga: brakuje kluczowych danych w sklepie'
                  : 'Wskazówki gotowości katalogu sklepu'}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {readiness.issues.map((issue) => (
                  <button
                    key={issue.id}
                    type="button"
                    disabled={!issue.category}
                    onClick={() => {
                      if (issue.category) {
                        setActiveCategory(issue.category);
                        setSearch('');
                      }
                    }}
                    title={issue.detail}
                    className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold transition-colors ${
                      issue.severity === 'critical'
                        ? 'bg-white border-rose-300 text-rose-800 hover:bg-rose-100'
                        : 'bg-white border-amber-300 text-amber-900 hover:bg-amber-100'
                    }`}
                  >
                    {issue.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          {products.length > 0 && (
            <button
              type="button"
              onClick={() => {
                const count = downloadCatalogCsv(products, store.numer);
                setFeedback({
                  kind: 'success',
                  text: `Pobrano pełną kopię katalogu (${count} pozycji) jako CSV.`,
                });
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 rounded-lg whitespace-nowrap"
            >
              <Download className="w-3 h-3" />
              <span>Kopia całego katalogu</span>
            </button>
          )}
        </div>
      )}

      {/* Category tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
        {CATEGORIES.map((cat) => {
          const active = cat === activeCategory;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setActiveCategory(cat);
                setSearch('');
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap flex items-center gap-1.5 ${
                active
                  ? 'bg-slate-900 text-white'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>{CATEGORY_META[cat].label}</span>
              <span
                className={`font-mono-num text-[11px] px-1.5 py-0.2 rounded ${
                  active ? 'bg-slate-700 text-slate-100' : 'bg-slate-100 text-slate-600'
                }`}
              >
                {categoryCounts[cat]}
              </span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-sm flex items-center justify-between ${
            feedback.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button type="button" onClick={() => setFeedback(null)} className="p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            data-usb-direct="true"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                const trimmed = search.trim();
                if (!trimmed) return;
                const match = findProductByBarcode(products, trimmed);
                if (match) {
                  e.preventDefault();
                  handleCatalogBarcodeScan(trimmed, 'usb');
                }
              }
            }}
            placeholder={`Szukaj w kategorii ${meta.label} lub zeskanuj EAN...`}
            className="w-full pl-9 pr-10 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-emerald-600"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-md"
              aria-label="Wyczyść wyszukiwanie"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              className="absolute right-1 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 rounded-md transition-colors"
              title="Zeskanuj kod EAN aparatem"
              aria-label="Zeskanuj kod EAN aparatem"
            >
              <ScanBarcode className="w-4 h-4" />
            </button>
          )}
        </div>
        <span className="text-xs font-mono-num text-slate-500">
          Wyświetlono: {filteredProducts.length}
        </span>
      </div>

      {/* Data Table */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                <th className="py-2.5 px-3">Referencja</th>
                {activeCategory !== 'opcjeceny' && <th className="py-2.5 px-3">EAN</th>}
                <th className="py-2.5 px-3">
                  {activeCategory === 'opcjeceny' ? 'Nazwa usługi' : 'Opis produktu'}
                </th>
                {(activeCategory === 'zaslony' ||
                  activeCategory === 'firany' ||
                  activeCategory === 'zaslonygotowe' ||
                  activeCategory === 'firanygotowe' ||
                  activeCategory === 'tasmykolka' ||
                  activeCategory === 'tasmymarszczace') && (
                  <th className="py-2.5 px-3">Rozmiar (cm)</th>
                )}
                {activeCategory === 'tasmymarszczace' && (
                  <th className="py-2.5 px-3">Marszczenie</th>
                )}
                {activeCategory === 'kolkadozaslon' && <th className="py-2.5 px-3">Szt./opak.</th>}
                {(activeCategory === 'kolkadozaslon' || activeCategory === 'nici') && (
                  <th className="py-2.5 px-3">Kolor</th>
                )}
                <th className="py-2.5 px-3 text-right">Cena (zł)</th>
                {canEdit && <th className="py-2.5 px-3 text-right">Akcje</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-sm text-slate-500">
                    <div className="space-y-3">
                      <p>
                        Brak pozycji w kategorii „{meta.label}”. Dodaj pierwszą pozycję lub zaimportuj raport CSV.
                      </p>
                      {canEdit &&
                        missingReadyMadeCount > 0 &&
                        (activeCategory === 'zaslonygotowe' || activeCategory === 'firanygotowe') && (
                          <button
                            type="button"
                            disabled={seedingCatalog}
                            onClick={() => void handleSeedReadyMade()}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg transition-colors"
                          >
                            <Database className="w-4 h-4" />
                            <span>
                              {seedingCatalog
                                ? 'Zapisywanie do bazy...'
                                : `Załaduj ${missingReadyMadeCount} pozycji „${meta.label}” do bazy sklepu`}
                            </span>
                          </button>
                        )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const isBusy = savingId === p.id;
                  const lockServiceName = activeCategory === 'opcjeceny' && !isAdmin;
                  return (
                    <tr key={`${store.id}_${p.id}`} className={`hover:bg-slate-50/60 ${isBusy ? 'opacity-60' : ''}`}>
                      <td className="py-1.5 px-3">
                        <EditableCell
                          type="text"
                          value={p.referencja}
                          disabled={!canEdit}
                          onCommit={(val) => handleFieldBlur(p, 'referencja', val)}
                          className="w-28 font-mono-num text-xs px-2 py-1 rounded border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white bg-transparent"
                        />
                      </td>
                      {activeCategory !== 'opcjeceny' && (
                        <td className="py-1.5 px-3">
                          <EditableCell
                            type="text"
                            value={p.ean || ''}
                            disabled={!canEdit}
                            onCommit={(val) => handleFieldBlur(p, 'ean', val)}
                            className="w-36 font-mono-num text-xs px-2 py-1 rounded border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white bg-transparent"
                          />
                        </td>
                      )}
                      <td className="py-1.5 px-3 min-w-[220px]">
                        <EditableCell
                          type="text"
                          value={activeCategory === 'opcjeceny' ? p.nazwa || '' : p.opis || ''}
                          disabled={!canEdit || lockServiceName}
                          title={
                            lockServiceName
                              ? 'Nazwę usługi cennikowej może zmieniać wyłącznie administrator'
                              : undefined
                          }
                          onCommit={(val) =>
                            handleFieldBlur(
                              p,
                              activeCategory === 'opcjeceny' ? 'nazwa' : 'opis',
                              val
                            )
                          }
                          className={`w-full text-xs px-2 py-1 rounded border border-transparent ${
                            lockServiceName
                              ? 'font-semibold text-slate-700 bg-slate-50 cursor-not-allowed'
                              : 'hover:border-slate-300 focus:border-emerald-600 focus:bg-white bg-transparent'
                          }`}
                        />
                      </td>
                      {(activeCategory === 'zaslony' ||
                        activeCategory === 'firany' ||
                        activeCategory === 'zaslonygotowe' ||
                        activeCategory === 'firanygotowe' ||
                        activeCategory === 'tasmykolka' ||
                        activeCategory === 'tasmymarszczace') && (
                        <td className="py-1.5 px-3">
                          <EditableCell
                            type="text"
                            value={p.rozmiar || ''}
                            disabled={!canEdit}
                            onCommit={(val) => handleFieldBlur(p, 'rozmiar', val)}
                            className="w-24 font-mono-num text-xs px-2 py-1 rounded border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white bg-transparent"
                          />
                        </td>
                      )}
                      {activeCategory === 'tasmymarszczace' && (
                        <td className="py-1.5 px-3">
                          <EditableCell
                            type="number"
                            step="0.1"
                            value={p.marszczenie ?? 2}
                            disabled={!canEdit}
                            onCommit={(val) => handleFieldBlur(p, 'marszczenie', val)}
                            className="w-20 font-mono-num text-xs px-2 py-1 rounded border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white bg-transparent"
                          />
                        </td>
                      )}
                      {activeCategory === 'kolkadozaslon' && (
                        <td className="py-1.5 px-3">
                          <EditableCell
                            type="number"
                            step="1"
                            value={p.ilosc ?? 8}
                            disabled={!canEdit}
                            onCommit={(val) => handleFieldBlur(p, 'ilosc', val)}
                            className="w-20 font-mono-num text-xs px-2 py-1 rounded border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white bg-transparent"
                          />
                        </td>
                      )}
                      {(activeCategory === 'kolkadozaslon' || activeCategory === 'nici') && (
                        <td className="py-1.5 px-3">
                          <EditableCell
                            type="text"
                            value={p.kolor || ''}
                            disabled={!canEdit}
                            onCommit={(val) => handleFieldBlur(p, 'kolor', val)}
                            className="w-28 text-xs px-2 py-1 rounded border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white bg-transparent"
                          />
                        </td>
                      )}
                      <td className="py-1.5 px-3 text-right">
                        <EditableCell
                          type="number"
                          step="0.01"
                          min={0}
                          value={p.cena}
                          disabled={!canEdit}
                          onCommit={(val) => handleFieldBlur(p, 'cena', val)}
                          className="w-24 text-right font-mono-num text-xs font-semibold text-emerald-800 px-2 py-1 rounded border border-transparent hover:border-slate-300 focus:border-emerald-600 focus:bg-white bg-transparent"
                        />
                      </td>
                      {canEdit && (
                        <td className="py-1.5 px-3 text-right whitespace-nowrap">
                          {confirmDeleteId === p.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteProduct(p.id)}
                                className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded"
                              >
                                Usuń
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-[11px] text-slate-600 bg-slate-100 rounded"
                              >
                                Anuluj
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                              title="Usuń produkt"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Product Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => {
            if (!creating) setAddModalOpen(false);
          }}
        >
          <form
            onSubmit={(e) => void handleCreateProduct(e)}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Nowa pozycja — {meta.label}
              </h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Referencja *</label>
                <input
                  type="text"
                  required
                  value={newProd.referencja}
                  onChange={(e) => setNewProd((p) => ({ ...p, referencja: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Cena (zł) *</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={newProd.cena}
                  onChange={(e) => setNewProd((p) => ({ ...p, cena: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {activeCategory === 'opcjeceny' ? (
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Nazwa usługi *</label>
                <input
                  type="text"
                  required
                  value={newProd.nazwa}
                  onChange={(e) => setNewProd((p) => ({ ...p, nazwa: e.target.value }))}
                  placeholder="np. SZYCIE PROSTE"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Kod EAN</label>
                  <input
                    type="text"
                    value={newProd.ean}
                    onChange={(e) => setNewProd((p) => ({ ...p, ean: e.target.value }))}
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Opis produktu *</label>
                  <input
                    type="text"
                    required
                    value={newProd.opis}
                    onChange={(e) => setNewProd((p) => ({ ...p, opis: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </>
            )}

            {(activeCategory === 'zaslony' ||
              activeCategory === 'firany' ||
              activeCategory === 'zaslonygotowe' ||
              activeCategory === 'firanygotowe' ||
              activeCategory === 'tasmykolka' ||
              activeCategory === 'tasmymarszczace') && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Rozmiar (cm)</label>
                  <input
                    type="text"
                    value={newProd.rozmiar}
                    onChange={(e) => setNewProd((p) => ({ ...p, rozmiar: e.target.value }))}
                    placeholder={
                      activeCategory === 'zaslonygotowe' || activeCategory === 'firanygotowe'
                        ? 'np. 140x280'
                        : 'np. 140 lub 5'
                    }
                    className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                  />
                </div>
                {activeCategory === 'tasmymarszczace' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Marszczenie</label>
                    <input
                      type="number"
                      step="0.1"
                      value={newProd.marszczenie}
                      onChange={(e) => setNewProd((p) => ({ ...p, marszczenie: e.target.value }))}
                      className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
              </div>
            )}

            {(activeCategory === 'kolkadozaslon' || activeCategory === 'nici') && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">Kolor</label>
                  <input
                    type="text"
                    value={newProd.kolor}
                    onChange={(e) => setNewProd((p) => ({ ...p, kolor: e.target.value }))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                {activeCategory === 'kolkadozaslon' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">Sztuk w paczce</label>
                    <input
                      type="number"
                      min={1}
                      value={newProd.ilosc}
                      onChange={(e) => setNewProd((p) => ({ ...p, ilosc: e.target.value }))}
                      className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
              >
                Anuluj
              </button>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg"
              >
                <Check className="w-4 h-4" />
                <span>{creating ? 'Dodawanie...' : 'Dodaj'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Camera & USB Barcode Scanner Modal */}
      {scannerOpen && (
        <BarcodeScannerModal
          subtitle="Skan automatycznie otworzy właściwą kategorię i produkt"
          onDetected={(code) => handleCatalogBarcodeScan(code, 'camera')}
          onClose={() => setScannerOpen(false)}
        />
      )}
    </div>
  );
}
