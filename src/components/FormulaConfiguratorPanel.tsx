import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Play,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  ACTIVE_QUOTE_FORMULA_KEYS,
  FORMULA_FUNCTIONS,
  FORMULA_VARIABLES,
  SUGGESTED_VARS_BY_STYLE,
  extractVariablesFromFormula,
  isFormulaKeyUsedByCalculator,
  normalizeFormulaExpression,
  simulateFormulaForCalculator,
  validateFormulaAcrossScenarios,
} from '../lib/safeMathParser';
import type { KolkaHeightOrigin } from '../lib/tailorChecks';
import type {
  CalculationFormula,
  FormulaStyle,
  FormulaType,
  StoreRecord,
} from '../types/domain';
import {
  cloneGlobalFormulasToStore,
  deleteGlobalFormulaAdmin,
  deleteStoreFormula,
  saveGlobalFormulaAdmin,
  saveStoreFormula,
} from '../services/firestoreService';

const FORMULA_TYPES: FormulaType[] = ['zasłony', 'firany'];
const FORMULA_STYLES: FormulaStyle[] = ['kółka', 'taśma', 'szelki', 'zabki', 'tunel'];

const KEYPAD_BUTTONS = [
  { label: '7', insert: '7' },
  { label: '8', insert: '8' },
  { label: '9', insert: '9' },
  { label: '÷', insert: ' / ' },
  { label: '4', insert: '4' },
  { label: '5', insert: '5' },
  { label: '6', insert: '6' },
  { label: '×', insert: ' * ' },
  { label: '1', insert: '1' },
  { label: '2', insert: '2' },
  { label: '3', insert: '3' },
  { label: '−', insert: ' - ' },
  { label: '0', insert: '0' },
  { label: '.', insert: '.' },
  { label: ',', insert: ', ' },
  { label: '+', insert: ' + ' },
  { label: '(', insert: '(' },
  { label: ')', insert: ')' },
  { label: '^', insert: ' ^ ' },
  { label: '√', insert: 'sqrt(' },
];

interface FormulaConfiguratorPanelProps {
  store: StoreRecord;
  globalFormulas: CalculationFormula[];
  storeFormulas: CalculationFormula[];
  uid: string;
  isAdmin: boolean;
  canEdit: boolean;
  onRefreshFormulas: () => Promise<void>;
}

export function FormulaConfiguratorPanel({
  store,
  globalFormulas,
  storeFormulas,
  uid,
  isAdmin,
  canEdit,
  onRefreshFormulas,
}: FormulaConfiguratorPanelProps) {
  const [scopeMode, setScopeMode] = useState<'store' | 'global'>('store');
  const [filterType, setFilterType] = useState<FormulaType>('zasłony');
  const [filterStyle, setFilterStyle] = useState<FormulaStyle>('kółka');

  const [selectedFormula, setSelectedFormula] = useState<CalculationFormula | null>(null);
  const [draftWzor, setDraftWzor] = useState('');
  const [draftNazwa, setDraftNazwa] = useState('');
  const [saving, setSaving] = useState(false);
  const [cloning, setCloning] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Add modal state
  const [addOpen, setAddOpen] = useState(false);
  const [newNazwa, setNewNazwa] = useState('');
  const [newWzor, setNewWzor] = useState('');

  // Live Test Vars + Kółka rod measurement toggle (matches calculator behavior)
  const [simPomiarKolka, setSimPomiarKolka] = useState<KolkaHeightOrigin>('gora');
  const [testVars, setTestVars] = useState<Record<string, number>>(() => {
    const init: Record<string, number> = {};
    for (const v of FORMULA_VARIABLES) init[v.key] = v.defaultValue;
    return init;
  });

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Defensive reset whenever active store changes so a draft from Store A can never overwrite Store B
  useEffect(() => {
    setSelectedFormula(null);
    setDraftWzor('');
    setDraftNazwa('');
    setConfirmDelete(false);
    setFeedback(null);
    setAddOpen(false);
  }, [store.id]);

  useEffect(() => {
    if (!addOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) setAddOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [addOpen, saving]);

  const visibleFormulas = useMemo(() => {
    const source = scopeMode === 'global' ? globalFormulas : storeFormulas;
    return source
      .filter((f) => f.typ === filterType && f.styl === filterStyle)
      .sort((a, b) => a.nazwa.localeCompare(b.nazwa, 'pl'));
  }, [scopeMode, globalFormulas, storeFormulas, filterType, filterStyle]);

  const detectedVars = useMemo(() => extractVariablesFromFormula(draftWzor), [draftWzor]);

  const liveSimulation = useMemo(
    () =>
      simulateFormulaForCalculator({
        expr: draftWzor,
        typ: selectedFormula?.typ ?? filterType,
        styl: selectedFormula?.styl ?? filterStyle,
        formulaKey: draftNazwa || selectedFormula?.nazwa || '',
        testVars,
        pomiarKolka: simPomiarKolka,
      }),
    [draftWzor, selectedFormula, filterType, filterStyle, draftNazwa, testVars, simPomiarKolka]
  );

  const validationReport = useMemo(
    () =>
      validateFormulaAcrossScenarios({
        expr: draftWzor,
        typ: selectedFormula?.typ ?? filterType,
        styl: selectedFormula?.styl ?? filterStyle,
        formulaKey: draftNazwa || selectedFormula?.nazwa || '',
        testVars,
        pomiarKolka: simPomiarKolka,
      }),
    [draftWzor, selectedFormula, filterType, filterStyle, draftNazwa, testVars, simPomiarKolka]
  );

  const newFormulaValidation = useMemo(() => {
    if (!addOpen || !newWzor.trim()) return null;
    return validateFormulaAcrossScenarios({
      expr: newWzor,
      typ: filterType,
      styl: filterStyle,
      formulaKey: newNazwa,
      testVars,
      pomiarKolka: simPomiarKolka,
    });
  }, [addOpen, newWzor, newNazwa, filterType, filterStyle, testVars, simPomiarKolka]);

  const insertAtCursor = (snippet: string) => {
    const el = textareaRef.current;
    if (!el) {
      setDraftWzor((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? draftWzor.length;
    const end = el.selectionEnd ?? draftWzor.length;
    const next = draftWzor.slice(0, start) + snippet + draftWzor.slice(end);
    setDraftWzor(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleSelectFormula = (f: CalculationFormula) => {
    setSelectedFormula(f);
    setDraftNazwa(f.nazwa);
    setDraftWzor(f.wzor);
    setConfirmDelete(false);
    setFeedback(null);
  };

  const handleSaveFormula = async () => {
    if (!selectedFormula) return;
    if (scopeMode === 'global' && !isAdmin) return;
    if (!canEdit) return;
    if (scopeMode === 'store' && selectedFormula.storeId && selectedFormula.storeId !== store.id) {
      setSelectedFormula(null);
      setFeedback({
        kind: 'error',
        text: 'Wybrany wzór należy do innego sklepu. Wybierz wzór ponownie dla bieżącego sklepu.',
      });
      return;
    }

    // Non-destructive normalization + multi-scenario validation before saving
    const cleaned = normalizeFormulaExpression(draftWzor);
    const report = validateFormulaAcrossScenarios({
      expr: cleaned,
      typ: selectedFormula.typ,
      styl: selectedFormula.styl,
      formulaKey: draftNazwa,
      testVars,
      pomiarKolka: simPomiarKolka,
    });
    if (!report.valid) {
      setFeedback({
        kind: 'error',
        text: `Wzór zawiera błąd: ${report.blockingError || 'niepoprawna składnia'}`,
      });
      return;
    }

    setSaving(true);
    setFeedback(null);
    try {
      if (scopeMode === 'global') {
        const updated = await saveGlobalFormulaAdmin({
          id: selectedFormula.id,
          typ: selectedFormula.typ,
          styl: selectedFormula.styl,
          nazwa: draftNazwa,
          wzor: cleaned,
          active: true,
          uid,
        });
        setSelectedFormula(updated);
        setDraftWzor(updated.wzor);
      } else {
        const updated = await saveStoreFormula({
          storeId: store.id,
          id: selectedFormula.id,
          typ: selectedFormula.typ,
          styl: selectedFormula.styl,
          nazwa: draftNazwa,
          wzor: cleaned,
          uid,
        });
        setSelectedFormula(updated);
        setDraftWzor(updated.wzor);
      }
      await onRefreshFormulas();
      setFeedback({ kind: 'success', text: `Zapisano wzór „${draftNazwa}”.` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się zapisać wzoru.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSelected = async () => {
    if (!selectedFormula) return;
    if (scopeMode === 'store' && selectedFormula.storeId && selectedFormula.storeId !== store.id) {
      setSelectedFormula(null);
      setConfirmDelete(false);
      setFeedback({
        kind: 'error',
        text: 'Wybrany wzór należy do innego sklepu. Odśwież widok przed usunięciem.',
      });
      return;
    }
    try {
      if (scopeMode === 'global') {
        await deleteGlobalFormulaAdmin(selectedFormula.id);
      } else {
        await deleteStoreFormula(store.id, selectedFormula.id);
      }
      setSelectedFormula(null);
      setDraftNazwa('');
      setDraftWzor('');
      setConfirmDelete(false);
      await onRefreshFormulas();
      setFeedback({ kind: 'success', text: 'Wzór został usunięty.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się usunąć wzoru.',
      });
    }
  };

  const handleCreateFormula = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeFormulaExpression(newWzor);
    const report = validateFormulaAcrossScenarios({
      expr: cleaned,
      typ: filterType,
      styl: filterStyle,
      formulaKey: newNazwa,
      testVars,
      pomiarKolka: simPomiarKolka,
    });
    if (!report.valid) {
      setFeedback({
        kind: 'error',
        text: `Błąd składni nowego wzoru: ${report.blockingError || 'sprawdź zmienne'}`,
      });
      return;
    }

    setSaving(true);
    try {
      const created =
        scopeMode === 'global'
          ? await saveGlobalFormulaAdmin({
              typ: filterType,
              styl: filterStyle,
              nazwa: newNazwa,
              wzor: cleaned,
              active: true,
              uid,
            })
          : await saveStoreFormula({
              storeId: store.id,
              typ: filterType,
              styl: filterStyle,
              nazwa: newNazwa,
              wzor: cleaned,
              uid,
            });
      setAddOpen(false);
      setNewNazwa('');
      setNewWzor('');
      await onRefreshFormulas();
      handleSelectFormula(created);
      setFeedback({ kind: 'success', text: `Dodano wzór „${created.nazwa}”.` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się dodać wzoru.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCloneGlobals = async () => {
    setCloning(true);
    setFeedback(null);
    try {
      const count = await cloneGlobalFormulasToStore({
        storeId: store.id,
        globalFormulas,
        existingStoreFormulas: storeFormulas,
        uid,
      });
      await onRefreshFormulas();
      setScopeMode('store');
      setFeedback({
        kind: 'success',
        text:
          count > 0
            ? `Skopiowano ${count} brakujących wzorów globalnych do sklepu ${store.numer} ${store.nazwa}.`
            : 'Wszystkie aktywne wzory globalne są już sklonowane w tym sklepie.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Błąd klonowania wzorów.',
      });
    } finally {
      setCloning(false);
    }
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    setFeedback(null);
    try {
      await onRefreshFormulas();
      setFeedback({ kind: 'success', text: `Odświeżono wzory sklepu ${store.numer} z bazy Firebase.` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się odświeżyć wzorów.',
      });
    } finally {
      setRefreshing(false);
    }
  };

  const suggestedVars = SUGGESTED_VARS_BY_STYLE[filterStyle] || [];
  const canEditCurrentScope = scopeMode === 'global' ? isAdmin : canEdit;
  const activeType = selectedFormula?.typ ?? filterType;
  const activeStyle = selectedFormula?.styl ?? filterStyle;

  const formattedCalcResult = useMemo(() => {
    if (!liveSimulation.ok || liveSimulation.calculatorValue === undefined) return '';
    const v = liveSimulation.calculatorValue;
    if (liveSimulation.unit === 'szt') {
      const base = `${v} szt.`;
      if (liveSimulation.impliedPacks !== undefined) {
        return `${base} (${liveSimulation.impliedPacks} opak.)`;
      }
      return base;
    }
    if (liveSimulation.unit === 'mb') {
      return `${v.toFixed(2).replace('.', ',')} mb`;
    }
    return v.toFixed(2).replace('.', ',');
  }, [liveSimulation]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 tracking-tight">
            Konfigurator wzorów obliczeniowych
          </h1>
          <p className="text-sm text-slate-500">
            Wzory sklepowe automatycznie nadpisują wzory globalne dla sklepu {store.numer} {store.nazwa}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleManualRefresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-200 rounded-lg whitespace-nowrap"
            title="Pobierz najnowsze wzory bezpośrednio z bazy Firebase"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Odświeżanie...' : 'Odśwież z bazy'}</span>
          </button>
          {canEdit && (
            <button
              type="button"
              disabled={cloning}
              onClick={() => void handleCloneGlobals()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap"
            >
              <Copy className="w-4 h-4 text-slate-500" />
              <span>{cloning ? 'Klonowanie...' : 'Klonuj wzory globalne do sklepu'}</span>
            </button>
          )}
          {canEditCurrentScope && (
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Dodaj wzór</span>
            </button>
          )}
        </div>
      </div>

      {/* Scope + Type + Style Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => {
              setScopeMode('store');
              setSelectedFormula(null);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              scopeMode === 'store' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Wzory sklepu ({storeFormulas.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setScopeMode('global');
              setSelectedFormula(null);
            }}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              scopeMode === 'global' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Wzory globalne ({globalFormulas.length})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {FORMULA_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => {
                setFilterType(t);
                setSelectedFormula(null);
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg border capitalize ${
                filterType === t
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {FORMULA_STYLES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setFilterStyle(s);
                setSelectedFormula(null);
              }}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg border capitalize ${
                filterStyle === s
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {s === 'zabki' ? 'żabki' : s}
            </button>
          ))}
        </div>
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

      {/* Split Workspace: Formula List + Editor & Tester */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left List */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600 uppercase tracking-wider">
            Wzory: {filterType} / {filterStyle === 'zabki' ? 'żabki' : filterStyle}
          </div>
          <div className="divide-y divide-slate-100">
            {visibleFormulas.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500 space-y-2">
                <div>Brak wzorów w tej sekcji.</div>
                {scopeMode === 'store' && (
                  <div className="text-slate-400">
                    Kalkulator używa domyślnie wzorów globalnych. Kliknij „Klonuj wzory globalne do sklepu”, aby dostosować je lokalnie.
                  </div>
                )}
              </div>
            ) : (
              visibleFormulas.map((f) => {
                const isSelected = selectedFormula?.id === f.id;
                const usedInCalc = isFormulaKeyUsedByCalculator(f.nazwa);
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => handleSelectFormula(f)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      isSelected ? 'bg-emerald-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono-num font-bold text-slate-900">
                        {f.nazwa}
                      </span>
                      {!usedInCalc && (
                        <span
                          className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded"
                          title="Kalkulator wylicza tę pozycję wewnętrznie i nie czyta bezpośrednio tego wzoru"
                        >
                          pomocniczy
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] font-mono-num text-slate-500 truncate mt-0.5">
                      {f.wzor}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right Editor & Live Tester */}
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {!selectedFormula ? (
            <div className="py-14 text-center text-sm text-slate-500">
              Wybierz wzór z listy po lewej stronie, aby go edytować lub przetestować w kalkulatorze wyrażeń.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold font-mono-num text-slate-900">
                      {selectedFormula.nazwa}
                    </h2>
                    {!liveSimulation.isUsedByCalculator && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                        <Info className="w-3 h-3" />
                        Nieodczytywany bezpośrednio przez kalkulator
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    Zakres: {scopeMode === 'global' ? 'Globalny (wszystkie sklepy)' : `Sklep ${store.numer} ${store.nazwa}`}
                  </p>
                </div>
                {canEditCurrentScope && (
                  <div className="flex items-center gap-2">
                    {confirmDelete ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleDeleteSelected()}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg"
                        >
                          Potwierdź usunięcie
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(false)}
                          className="px-3 py-1.5 text-xs text-slate-600 bg-slate-100 rounded-lg"
                        >
                          Anuluj
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Usuń
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={saving || !validationReport.valid}
                      onClick={() => void handleSaveFormula()}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{saving ? 'Zapisywanie...' : 'Zapisz wzór'}</span>
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Wyrażenie matematyczne (SafeMathParser — kropka w ułamkach, bez auto-zamian stałych)
                </label>
                <textarea
                  ref={textareaRef}
                  rows={3}
                  disabled={!canEditCurrentScope}
                  value={draftWzor}
                  onChange={(e) => setDraftWzor(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
                />
              </div>

              {/* Variables + Functions + Keypad */}
              {canEditCurrentScope && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  <div className="md:col-span-7 space-y-3">
                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-slate-600">
                        Zmienne (kliknij, aby wstawić do wzoru)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {FORMULA_VARIABLES.filter((v) => v.key !== 'ilosc').map((v) => {
                          const isSuggested = suggestedVars.includes(v.key);
                          return (
                            <button
                              key={v.key}
                              type="button"
                              onClick={() => insertAtCursor(v.key)}
                              title={v.label}
                              className={`px-2 py-1 text-xs font-mono-num rounded-md border transition-colors ${
                                isSuggested
                                  ? 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-emerald-100'
                                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {v.key}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-xs font-semibold text-slate-600">
                        Funkcje matematyczne
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {FORMULA_FUNCTIONS.map((fn) => (
                          <button
                            key={fn.name}
                            type="button"
                            onClick={() => insertAtCursor(fn.insert)}
                            title={`${fn.signature} — ${fn.description}`}
                            className="px-2 py-1 text-xs font-mono-num rounded-md border bg-sky-50 border-sky-200 text-sky-900 hover:bg-sky-100 transition-colors"
                          >
                            {fn.signature}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="md:col-span-5 space-y-1.5">
                    <div className="text-xs font-semibold text-slate-600">Klawiatura</div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {KEYPAD_BUTTONS.map((btn) => (
                        <button
                          key={btn.label}
                          type="button"
                          onClick={() => insertAtCursor(btn.insert)}
                          className="py-1.5 text-sm font-mono-num font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md"
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Live Test Panel — synchronized with quoteEngine.ts rules */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 uppercase tracking-wider">
                      <Play className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Symulator testowy (zgodny z kalkulatorem)</span>
                    </div>
                    {activeStyle === 'kółka' && (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] text-slate-500">Pomiar kółek:</span>
                        <button
                          type="button"
                          onClick={() => setSimPomiarKolka('gora')}
                          className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                            simPomiarKolka === 'gora'
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          Od góry tkaniny
                        </button>
                        <button
                          type="button"
                          onClick={() => setSimPomiarKolka('drazek')}
                          className={`px-2 py-0.5 text-[11px] font-medium rounded border transition-colors ${
                            simPomiarKolka === 'drazek'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                          }`}
                        >
                          Od drążka
                        </button>
                      </div>
                    )}
                  </div>

                  {liveSimulation.ok ? (
                    <div className="text-right">
                      <div className="text-sm font-mono-num font-bold text-emerald-700">
                        Kalkulator: {formattedCalcResult}
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-500">
                        Wynik surowy: {liveSimulation.rawValue?.toFixed(4)}
                      </div>
                    </div>
                  ) : (
                    <div className="text-xs font-mono-num font-semibold text-rose-600 max-w-md text-right">
                      {liveSimulation.error}
                    </div>
                  )}
                </div>

                {liveSimulation.appliedRules.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {liveSimulation.appliedRules.map((rule) => (
                      <span
                        key={rule}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-700 bg-white border border-slate-200 px-2 py-0.5 rounded-md"
                      >
                        <Info className="w-3 h-3 text-emerald-700 shrink-0" />
                        <span>{rule}</span>
                      </span>
                    ))}
                  </div>
                )}

                {detectedVars.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                    {detectedVars.map((vKey) => {
                      const isFiranyForcedZero = activeType === 'firany' && activeStyle !== 'kółka' && activeStyle !== 'zabki' && activeStyle !== 'szelki';
                      const isForcedZeroFirany = isFiranyForcedZero && vKey === 'obszycie';
                      const isAutoCzyObszycie = vKey === 'czy_obszycie';
                      const isReadOnlyVar = isForcedZeroFirany || isAutoCzyObszycie;
                      const displayVal = isForcedZeroFirany
                        ? 0
                        : isAutoCzyObszycie
                          ? !isFiranyForcedZero && (Number(testVars.obszycie) || 0) > 0
                            ? 1
                            : 0
                          : (testVars[vKey] ?? 0);
                      return (
                        <div key={vKey}>
                          <label className="block text-[11px] font-mono-num text-slate-500 mb-0.5">
                            {vKey}
                            {isForcedZeroFirany && (
                              <span className="ml-1 text-[10px] text-amber-700">(firany = 0)</span>
                            )}
                            {isAutoCzyObszycie && (
                              <span className="ml-1 text-[10px] text-emerald-700">(auto z obszycia)</span>
                            )}
                          </label>
                          <input
                            type="number"
                            step="any"
                            disabled={isReadOnlyVar}
                            value={displayVal}
                            onChange={(e) =>
                              setTestVars((prev) => ({
                                ...prev,
                                [vKey]: parseFloat(e.target.value) || 0,
                              }))
                            }
                            className={`w-full px-2 py-1 text-xs font-mono-num border rounded-md ${
                              isReadOnlyVar
                                ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                                : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Multi-point boundary validation summary */}
                <div className="pt-2 border-t border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                      <ShieldCheck className="w-3.5 h-3.5 text-slate-600" />
                      <span>Walidacja wielopunktowa ({validationReport.checkedScenarios} scenariuszy)</span>
                    </div>
                    {validationReport.valid && validationReport.minResult !== null && validationReport.maxResult !== null && (
                      <span className="text-[11px] font-mono-num text-slate-500">
                        Zakres wyników: {validationReport.minResult.toFixed(2)} – {validationReport.maxResult.toFixed(2)}
                      </span>
                    )}
                  </div>

                  {validationReport.errors.length > 0 ? (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 space-y-1">
                      {validationReport.errors.map((issue, idx) => (
                        <div key={idx} className="flex items-start gap-1.5 text-xs text-rose-800">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                          <span>
                            <strong className="font-semibold">{issue.scenario}:</strong> {issue.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : validationReport.warnings.length > 0 ? (
                    <div className="rounded-lg bg-amber-50 border border-amber-200 p-2.5 space-y-1">
                      {validationReport.warnings.map((issue, idx) => (
                        <div key={idx} className="flex items-start gap-1.5 text-xs text-amber-900">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            <strong className="font-semibold">{issue.scenario}:</strong> {issue.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Wzór przeszedł wszystkie testy składniowe i brzegowe bez błędów ani wartości ujemnych.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add Formula Modal */}
      {addOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
          onClick={() => {
            if (!saving) setAddOpen(false);
          }}
        >
          <form
            onSubmit={(e) => void handleCreateFormula(e)}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Dodaj wzór ({filterType} / {filterStyle === 'zabki' ? 'żabki' : filterStyle})
              </h3>
              <button type="button" onClick={() => setAddOpen(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-600">
                Klucz wzoru (aktywne klucze kalkulatora poniżej)
              </label>
              <input
                type="text"
                required
                value={newNazwa}
                onChange={(e) => setNewNazwa(e.target.value)}
                placeholder="ilosc_tkaniny"
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
              />
              <div className="flex flex-wrap gap-1">
                {ACTIVE_QUOTE_FORMULA_KEYS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setNewNazwa(key)}
                    className={`px-1.5 py-0.5 text-[11px] font-mono-num rounded border transition-colors ${
                      newNazwa === key
                        ? 'bg-emerald-700 text-white border-emerald-700'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {key}
                  </button>
                ))}
              </div>
              {newNazwa.trim() && !isFormulaKeyUsedByCalculator(newNazwa) && (
                <p className="text-[11px] text-amber-700">
                  Uwaga: klucz „{newNazwa.trim()}” nie jest bezpośrednio odczytywany przez silnik kalkulatora.
                </p>
              )}
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Wyrażenie matematyczne
              </label>
              <textarea
                rows={3}
                required
                value={newWzor}
                onChange={(e) => setNewWzor(e.target.value)}
                placeholder="(szerokosc + 10) / cm_na_metr"
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg"
              />
              {newFormulaValidation && (
                <div className="mt-1.5 text-xs">
                  {newFormulaValidation.valid ? (
                    <span className="text-emerald-700">
                      ✓ Poprawne wyrażenie ({newFormulaValidation.checkedScenarios} testów brzegowych)
                    </span>
                  ) : (
                    <span className="text-rose-600">{newFormulaValidation.blockingError}</span>
                  )}
                </div>
              )}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-4 py-2 text-sm text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                Anuluj
              </button>
              <button
                type="submit"
                disabled={saving || (newFormulaValidation !== null && !newFormulaValidation.valid)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg"
              >
                <Check className="w-4 h-4" />
                <span>Dodaj wzór</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
