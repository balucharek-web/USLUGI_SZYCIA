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
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  Undo2,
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
import { getLegacyFormulaMigration } from '../lib/quoteEngine';

const FORMULA_TYPES: FormulaType[] = ['zasłony', 'firany'];
const FORMULA_STYLES: FormulaStyle[] = ['kółka', 'taśma', 'szelki', 'zabki', 'tunel'];

const FORMULA_KEY_META: Record<string, { label: string; hint: string }> = {
  ilosc_tkaniny: {
    label: 'Ilość tkaniny',
    hint: 'Ile metrów bieżących tkaniny potrzeba do uszycia.',
  },
  szycie_proste: {
    label: 'Szycie proste',
    hint: 'Ile metrów bieżących przeszyć prostych (boki, dół, góra).',
  },
  wszycie_tasmy: {
    label: 'Wszycie taśmy',
    hint: 'Ile metrów bieżących wszycia taśmy lub taśmy usztywniającej.',
  },
  tasma_marszczaca: {
    label: 'Ilość taśmy',
    hint: 'Ile metrów bieżących taśmy marszczącej / do kółek doliczyć.',
  },
  ilosc_kolek: {
    label: 'Ilość kółek',
    hint: 'Łączna liczba kółek do nabicia (kalkulator zaokrągla do parzystej).',
  },
  ilosc_paczek_kolek: {
    label: 'Paczki kółek',
    hint: 'Wzór pomocniczy — kalkulator liczy paczki automatycznie z ilości kółek.',
  },
  koszt_kolek: {
    label: 'Koszt kółek',
    hint: 'Wzór pomocniczy — kalkulator liczy koszt na podstawie ceny wybranego produktu.',
  },
  ilosc_szelek: {
    label: 'Ilość szelek',
    hint: 'Liczba szelek (kalkulator zaokrągla do parzystej).',
  },
  koszt_tkaniny: {
    label: 'Koszt tkaniny',
    hint: 'Wzór pomocniczy — kalkulator mnoży ilość tkaniny przez cenę z katalogu.',
  },
};

function getFormulaKeyMeta(key: string): { label: string; hint: string } {
  const clean = key.trim();
  const known = FORMULA_KEY_META[clean];
  if (known) return known;
  return {
    label: clean.replace(/_/g, ' '),
    hint: isFormulaKeyUsedByCalculator(clean)
      ? 'Wzór aktywnie używany w kalkulatorze.'
      : 'Wzór pomocniczy — nie zmienia bezpośrednio ceny w kalkulatorze.',
  };
}

const VARIABLE_LABEL_MAP = new Map<string, string>(
  FORMULA_VARIABLES.map((v) => [v.key, v.label])
);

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

type PendingNavigationAction =
  | { kind: 'formula'; formula: CalculationFormula }
  | { kind: 'scope'; scope: 'store' | 'global' }
  | { kind: 'type'; type: FormulaType }
  | { kind: 'style'; style: FormulaStyle }
  | { kind: 'openAdd' };

interface FormulaConfiguratorPanelProps {
  store: StoreRecord;
  globalFormulas: CalculationFormula[];
  storeFormulas: CalculationFormula[];
  uid: string;
  isAdmin: boolean;
  canEdit: boolean;
  onRefreshFormulas: () => Promise<void>;
}

interface ExpressionBuilderToolsProps {
  suggestedVars: string[];
  onInsert: (snippet: string, hint?: string) => void;
  activeHint: string | null;
  compact?: boolean;
}

function ExpressionBuilderTools({
  suggestedVars,
  onInsert,
  activeHint,
  compact = false,
}: ExpressionBuilderToolsProps) {
  return (
    <div className="space-y-3">
      <div className={`grid grid-cols-1 ${compact ? 'sm:grid-cols-12' : 'md:grid-cols-12'} gap-3`}>
        <div className={`${compact ? 'sm:col-span-7' : 'md:col-span-7'} space-y-2.5`}>
          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-700">
              Zmienne <span className="font-normal text-slate-500">(kliknij, aby wstawić)</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {FORMULA_VARIABLES.filter((v) => v.key !== 'ilosc').map((v) => {
                const isSuggested = suggestedVars.includes(v.key);
                return (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => onInsert(v.key, `${v.key} — ${v.label}`)}
                    title={v.label}
                    className={`px-2 py-1 text-left rounded-md border transition-colors ${
                      isSuggested
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-950 hover:bg-emerald-100'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-[11px] font-mono-num font-bold leading-tight">{v.key}</div>
                    <div
                      className={`text-[10px] leading-tight ${
                        isSuggested ? 'text-emerald-800/85' : 'text-slate-500'
                      }`}
                    >
                      {v.label}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <div className="text-xs font-semibold text-slate-700">Funkcje</div>
            <div className="flex flex-wrap gap-1.5">
              {FORMULA_FUNCTIONS.map((fn) => (
                <button
                  key={fn.name}
                  type="button"
                  onClick={() => onInsert(fn.insert, `${fn.signature} — ${fn.description}`)}
                  title={`${fn.signature} — ${fn.description}`}
                  className="px-2 py-1 text-xs font-mono-num rounded-md border bg-sky-50 border-sky-200 text-sky-900 hover:bg-sky-100 transition-colors"
                >
                  {fn.signature}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={`${compact ? 'sm:col-span-5' : 'md:col-span-5'} space-y-1`}>
          <div className="text-xs font-semibold text-slate-700">Klawiatura</div>
          <div className="grid grid-cols-4 gap-1.5">
            {KEYPAD_BUTTONS.map((btn) => (
              <button
                key={btn.label}
                type="button"
                onClick={() => onInsert(btn.insert)}
                className="py-1.5 text-sm font-mono-num font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-md"
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {activeHint && (
        <div className="flex items-start gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
          <Info className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
          <span>{activeHint}</span>
        </div>
      )}
    </div>
  );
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
  const [confirmRestoreGlobal, setConfirmRestoreGlobal] = useState(false);
  const [pendingAction, setPendingAction] = useState<PendingNavigationAction | null>(null);
  const [builderHint, setBuilderHint] = useState<string | null>(null);
  const [modalHint, setModalHint] = useState<string | null>(null);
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
  const newTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Defensive reset whenever active store changes so a draft from Store A can never overwrite Store B
  useEffect(() => {
    setSelectedFormula(null);
    setDraftWzor('');
    setDraftNazwa('');
    setConfirmDelete(false);
    setConfirmRestoreGlobal(false);
    setPendingAction(null);
    setBuilderHint(null);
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

  const globalLookup = useMemo(() => {
    const map = new Map<string, CalculationFormula>();
    for (const g of globalFormulas) {
      map.set(`${g.typ}::${g.styl}::${g.nazwa.trim()}`, g);
    }
    return map;
  }, [globalFormulas]);

  const visibleFormulas = useMemo(() => {
    const source = scopeMode === 'global' ? globalFormulas : storeFormulas;
    return source
      .filter((f) => f.typ === filterType && f.styl === filterStyle)
      .sort((a, b) =>
        getFormulaKeyMeta(a.nazwa).label.localeCompare(getFormulaKeyMeta(b.nazwa).label, 'pl')
      );
  }, [scopeMode, globalFormulas, storeFormulas, filterType, filterStyle]);

  const matchingGlobalForSelected = useMemo(() => {
    if (!selectedFormula || scopeMode !== 'store') return null;
    return (
      globalLookup.get(
        `${selectedFormula.typ}::${selectedFormula.styl}::${selectedFormula.nazwa.trim()}`
      ) ?? null
    );
  }, [selectedFormula, scopeMode, globalLookup]);

  const isSelectedDifferentFromGlobal = useMemo(() => {
    if (!selectedFormula || !matchingGlobalForSelected) return false;
    return (
      normalizeFormulaExpression(selectedFormula.wzor) !==
      normalizeFormulaExpression(matchingGlobalForSelected.wzor)
    );
  }, [selectedFormula, matchingGlobalForSelected]);

  const isDirty = useMemo(() => {
    if (!selectedFormula) return false;
    return (
      normalizeFormulaExpression(draftWzor) !== normalizeFormulaExpression(selectedFormula.wzor) ||
      draftNazwa.trim() !== selectedFormula.nazwa.trim()
    );
  }, [selectedFormula, draftWzor, draftNazwa]);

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

  const insertIntoTextarea = (
    el: HTMLTextAreaElement | null,
    currentVal: string,
    setVal: React.Dispatch<React.SetStateAction<string>>,
    snippet: string
  ) => {
    if (!el) {
      setVal((prev) => prev + snippet);
      return;
    }
    const start = el.selectionStart ?? currentVal.length;
    const end = el.selectionEnd ?? currentVal.length;
    const next = currentVal.slice(0, start) + snippet + currentVal.slice(end);
    setVal(next);
    requestAnimationFrame(() => {
      el.focus();
      const pos = start + snippet.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const applyNavigationAction = (action: PendingNavigationAction) => {
    setPendingAction(null);
    setConfirmDelete(false);
    setConfirmRestoreGlobal(false);
    setBuilderHint(null);
    setFeedback(null);

    if (action.kind === 'formula') {
      setSelectedFormula(action.formula);
      setDraftNazwa(action.formula.nazwa);
      setDraftWzor(action.formula.wzor);
    } else if (action.kind === 'scope') {
      setScopeMode(action.scope);
      setSelectedFormula(null);
      setDraftNazwa('');
      setDraftWzor('');
    } else if (action.kind === 'type') {
      setFilterType(action.type);
      setSelectedFormula(null);
      setDraftNazwa('');
      setDraftWzor('');
    } else if (action.kind === 'style') {
      setFilterStyle(action.style);
      setSelectedFormula(null);
      setDraftNazwa('');
      setDraftWzor('');
    } else if (action.kind === 'openAdd') {
      setModalHint(null);
      setAddOpen(true);
    }
  };

  const requestNavigation = (action: PendingNavigationAction) => {
    if (
      action.kind === 'formula' &&
      selectedFormula &&
      action.formula.id === selectedFormula.id
    ) {
      return;
    }
    if (action.kind === 'scope' && action.scope === scopeMode) return;
    if (action.kind === 'type' && action.type === filterType) return;
    if (action.kind === 'style' && action.style === filterStyle) return;

    if (isDirty) {
      setPendingAction(action);
      return;
    }
    applyNavigationAction(action);
  };

  const handleSaveFormula = async (): Promise<boolean> => {
    if (!selectedFormula) return false;
    if (scopeMode === 'global' && !isAdmin) return false;
    if (!canEdit) return false;
    if (scopeMode === 'store' && selectedFormula.storeId && selectedFormula.storeId !== store.id) {
      setSelectedFormula(null);
      setFeedback({
        kind: 'error',
        text: 'Wybrany wzór należy do innego sklepu. Wybierz wzór ponownie dla bieżącego sklepu.',
      });
      return false;
    }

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
      return false;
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
      setFeedback({
        kind: 'success',
        text: `Zapisano wzór „${getFormulaKeyMeta(draftNazwa).label}” (${draftNazwa}).`,
      });
      return true;
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się zapisać wzoru.',
      });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndContinue = async () => {
    const action = pendingAction;
    if (!action) return;
    const ok = await handleSaveFormula();
    if (ok) {
      applyNavigationAction(action);
    }
  };

  const handleRestoreGlobal = async () => {
    if (!selectedFormula || !matchingGlobalForSelected || scopeMode !== 'store' || !canEdit) return;
    setSaving(true);
    setFeedback(null);
    try {
      const updated = await saveStoreFormula({
        storeId: store.id,
        id: selectedFormula.id,
        typ: selectedFormula.typ,
        styl: selectedFormula.styl,
        nazwa: selectedFormula.nazwa,
        wzor: normalizeFormulaExpression(matchingGlobalForSelected.wzor),
        uid,
      });
      setSelectedFormula(updated);
      setDraftNazwa(updated.nazwa);
      setDraftWzor(updated.wzor);
      setConfirmRestoreGlobal(false);
      await onRefreshFormulas();
      setFeedback({
        kind: 'success',
        text: `Przywrócono wzór globalny dla „${getFormulaKeyMeta(updated.nazwa).label}”.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się przywrócić wzoru globalnego.',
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
        text: `Błąd w nowym wzorze: ${report.blockingError || 'sprawdź użyte zmienne'}`,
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
      setModalHint(null);
      await onRefreshFormulas();
      setSelectedFormula(created);
      setDraftNazwa(created.nazwa);
      setDraftWzor(created.wzor);
      setFeedback({
        kind: 'success',
        text: `Dodano wzór „${getFormulaKeyMeta(created.nazwa).label}” (${created.nazwa}).`,
      });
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
            : 'Wszystkie aktywne wzory globalne są już w tym sklepie.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Błąd kopiowania wzorów.',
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
      setFeedback({ kind: 'success', text: `Odświeżono wzory sklepu ${store.numer} z bazy.` });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Nie udało się odświeżyć wzorów.',
      });
    } finally {
      setRefreshing(false);
    }
  };

  const [syncingLegacy, setSyncingLegacy] = useState(false);

  const legacyMigrations = useMemo(() => {
    const items: Array<{ formula: CalculationFormula; nextWzor: string }> = [];
    if (isAdmin) {
      for (const f of globalFormulas) {
        const nextWzor = getLegacyFormulaMigration(f);
        if (nextWzor) items.push({ formula: f, nextWzor });
      }
    }
    if (canEdit) {
      for (const f of storeFormulas) {
        const nextWzor = getLegacyFormulaMigration(f);
        if (nextWzor) items.push({ formula: f, nextWzor });
      }
    }
    return items;
  }, [globalFormulas, storeFormulas, isAdmin, canEdit]);

  const handleSyncLegacyFormulas = async () => {
    if (legacyMigrations.length === 0 || syncingLegacy) return;
    setSyncingLegacy(true);
    setFeedback(null);
    let updatedCount = 0;
    const totalCount = legacyMigrations.length;
    try {
      for (const { formula, nextWzor } of legacyMigrations) {
        if (formula.scope === 'global') {
          await saveGlobalFormulaAdmin({
            id: formula.id,
            typ: formula.typ,
            styl: formula.styl,
            nazwa: formula.nazwa,
            wzor: nextWzor,
            active: formula.active !== false,
            uid,
          });
        } else {
          await saveStoreFormula({
            storeId: formula.storeId || store.id,
            id: formula.id,
            typ: formula.typ,
            styl: formula.styl,
            nazwa: formula.nazwa,
            wzor: nextWzor,
            uid,
          });
        }
        updatedCount += 1;
      }
      setFeedback({
        kind: 'success',
        text: `Zaktualizowano ${updatedCount} wzorów w bazie do trybu „na płasko” i obsługi ołowianki.`,
      });
    } catch (err) {
      const baseMsg =
        err instanceof Error
          ? err.message
          : 'Nie udało się zaktualizować wzorów w bazie.';
      const partialNote =
        updatedCount > 0
          ? ` (zaktualizowano ${updatedCount} z ${totalCount} przed wystąpieniem błędu)`
          : '';
      setFeedback({
        kind: 'error',
        text: `Błąd aktualizacji wzorów${partialNote}: ${baseMsg}`,
      });
    } finally {
      if (updatedCount > 0) {
        try {
          await onRefreshFormulas();
        } catch {
          // Non-fatal: feedback above already informs the user
        }
      }
      setSyncingLegacy(false);
    }
  };

  const suggestedVars = SUGGESTED_VARS_BY_STYLE[filterStyle] || [];
  const canEditCurrentScope = scopeMode === 'global' ? isAdmin : canEdit;
  const activeType = selectedFormula?.typ ?? filterType;
  const activeStyle = selectedFormula?.styl ?? filterStyle;
  const selectedMeta = selectedFormula ? getFormulaKeyMeta(selectedFormula.nazwa) : null;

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
            Konfigurator wzorów
          </h1>
          <p className="text-sm text-slate-500">
            Wzory sklepu {store.numer} {store.nazwa} mają pierwszeństwo przed wzorami globalnymi.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleManualRefresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 disabled:opacity-50 border border-slate-200 rounded-lg whitespace-nowrap"
            title="Pobierz najnowsze wzory z bazy"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-slate-500 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Odświeżanie...' : 'Odśwież'}</span>
          </button>
          {canEdit && (
            <button
              type="button"
              disabled={cloning}
              onClick={() => void handleCloneGlobals()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-lg whitespace-nowrap"
            >
              <Copy className="w-4 h-4 text-slate-500" />
              <span>{cloning ? 'Kopiowanie...' : 'Kopiuj globalne do sklepu'}</span>
            </button>
          )}
          {canEditCurrentScope && (
            <button
              type="button"
              onClick={() => requestNavigation({ kind: 'openAdd' })}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Dodaj wzór</span>
            </button>
          )}
        </div>
      </div>

      {legacyMigrations.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="text-xs text-amber-950 leading-relaxed">
              <strong className="font-semibold">
                Wykryto {legacyMigrations.length}{' '}
                {legacyMigrations.length === 1
                  ? 'starszy wzór'
                  : legacyMigrations.length < 5
                    ? 'starsze wzory'
                    : 'starszych wzorów'}{' '}
                w bazie:
              </strong>{' '}
              kalkulator już przelicza je automatycznie po nowemu (na płasko + ołowianka). Kliknij przycisk, aby zaktualizować same wpisy w bazie danych i zachować pełną zgodność podglądu.
            </div>
          </div>
          <button
            type="button"
            disabled={syncingLegacy}
            onClick={() => void handleSyncLegacyFormulas()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncingLegacy ? 'animate-spin' : ''}`} />
            <span>{syncingLegacy ? 'Aktualizuję...' : 'Zaktualizuj wzory w bazie'}</span>
          </button>
        </div>
      )}

      {/* Scope + Type + Style Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-4">
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => requestNavigation({ kind: 'scope', scope: 'store' })}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
              scopeMode === 'store' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Wzory sklepu ({storeFormulas.length})
          </button>
          <button
            type="button"
            onClick={() => requestNavigation({ kind: 'scope', scope: 'global' })}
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
              onClick={() => requestNavigation({ kind: 'type', type: t })}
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
              onClick={() => requestNavigation({ kind: 'style', style: s })}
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

      {/* Unsaved Changes Guard Banner */}
      {pendingAction && (
        <div className="rounded-xl border-2 border-amber-400 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-2 text-sm text-amber-950">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              Masz niezapisane zmiany we wzorze{' '}
              <strong>„{selectedMeta?.label ?? selectedFormula?.nazwa}”</strong>. Co zrobić?
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setPendingAction(null)}
              className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
            >
              Zostań
            </button>
            <button
              type="button"
              onClick={() => applyNavigationAction(pendingAction)}
              className="px-3 py-1.5 text-xs font-semibold text-amber-950 bg-amber-200 hover:bg-amber-300 rounded-lg"
            >
              Odrzuć zmiany
            </button>
            {canEditCurrentScope && (
              <button
                type="button"
                disabled={saving || !validationReport.valid}
                onClick={() => void handleSaveAndContinue()}
                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-lg"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Zapisz i przejdź</span>
              </button>
            )}
          </div>
        </div>
      )}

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
                    Kalkulator używa teraz wzorów globalnych. Kliknij „Kopiuj globalne do sklepu”, aby dostosować je dla tego sklepu.
                  </div>
                )}
              </div>
            ) : (
              visibleFormulas.map((f) => {
                const isSelected = selectedFormula?.id === f.id;
                const usedInCalc = isFormulaKeyUsedByCalculator(f.nazwa);
                const meta = getFormulaKeyMeta(f.nazwa);
                const globalMatch =
                  scopeMode === 'store'
                    ? globalLookup.get(`${f.typ}::${f.styl}::${f.nazwa.trim()}`) ?? null
                    : null;
                const isModifiedVsGlobal =
                  globalMatch !== null &&
                  normalizeFormulaExpression(f.wzor) !==
                    normalizeFormulaExpression(globalMatch.wzor);
                const isSameAsGlobal =
                  globalMatch !== null && !isModifiedVsGlobal;

                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => requestNavigation({ kind: 'formula', formula: f })}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      isSelected ? 'bg-emerald-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 leading-tight">
                          {meta.label}
                        </div>
                        <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">
                          {f.nazwa}
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {scopeMode === 'store' && isModifiedVsGlobal && (
                          <span className="text-[10px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded">
                            zmieniony
                          </span>
                        )}
                        {scopeMode === 'store' && isSameAsGlobal && (
                          <span className="text-[10px] font-medium text-slate-500">
                            = globalny
                          </span>
                        )}
                        {scopeMode === 'store' && !globalMatch && (
                          <span className="text-[10px] font-medium text-slate-500">
                            tylko sklep
                          </span>
                        )}
                        {!usedInCalc && (
                          <span
                            className="text-[10px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded"
                            title="Wzór pomocniczy — kalkulator liczy tę pozycję wewnętrznie"
                          >
                            pomocniczy
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="text-[11px] font-mono-num text-slate-500 truncate mt-1">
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
          {!selectedFormula || !selectedMeta ? (
            <div className="py-14 text-center text-sm text-slate-500">
              Wybierz wzór z listy po lewej stronie, aby zobaczyć opis, edytować go i od razu sprawdzić wynik.
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">
                      {selectedMeta.label}
                    </h2>
                    <span className="text-xs font-mono-num text-slate-400">
                      ({selectedFormula.nazwa})
                    </span>
                    {isDirty && (
                      <span className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-300 px-2 py-0.5 rounded-md">
                        Niezapisane zmiany
                      </span>
                    )}
                    {scopeMode === 'store' && isSelectedDifferentFromGlobal && (
                      <span className="text-[11px] font-semibold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded-md">
                        Zmieniony względem globalnego
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">{selectedMeta.hint}</p>
                  <p className="text-[11px] text-slate-500">
                    Zakres:{' '}
                    {scopeMode === 'global'
                      ? 'Globalny (wszystkie sklepy bez własnego wzoru)'
                      : `Sklep ${store.numer} ${store.nazwa}`}
                  </p>
                </div>

                {canEditCurrentScope && (
                  <div className="flex flex-wrap items-center gap-2">
                    {isDirty && (
                      <button
                        type="button"
                        onClick={() => {
                          setDraftNazwa(selectedFormula.nazwa);
                          setDraftWzor(selectedFormula.wzor);
                          setFeedback(null);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                      >
                        <Undo2 className="w-3.5 h-3.5" />
                        <span>Cofnij zmiany</span>
                      </button>
                    )}

                    {scopeMode === 'store' && isSelectedDifferentFromGlobal && !confirmRestoreGlobal && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDelete(false);
                          setConfirmRestoreGlobal(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Przywróć globalny</span>
                      </button>
                    )}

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
                        onClick={() => {
                          setConfirmRestoreGlobal(false);
                          setConfirmDelete(true);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Usuń</span>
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

              {/* Restore Global Inline Confirm */}
              {confirmRestoreGlobal && matchingGlobalForSelected && (
                <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 space-y-2">
                  <div className="text-xs text-sky-950 font-medium">
                    Zastąpić obecny wzór sklepu domyślnym wzorem globalnym?
                  </div>
                  <div className="text-xs font-mono-num text-sky-900 bg-white border border-sky-200 rounded-lg px-2.5 py-1.5 break-all">
                    {matchingGlobalForSelected.wzor}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleRestoreGlobal()}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 disabled:opacity-50 rounded-lg"
                    >
                      Tak, przywróć globalny
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRestoreGlobal(false)}
                      className="px-3 py-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg"
                    >
                      Anuluj
                    </button>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Wzór obliczeniowy{' '}
                  <span className="font-normal text-slate-500">
                    (użyj kropki w ułamkach, np. 0.5)
                  </span>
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
                <ExpressionBuilderTools
                  suggestedVars={suggestedVars}
                  activeHint={builderHint}
                  onInsert={(snippet, hint) => {
                    if (hint) setBuilderHint(hint);
                    insertIntoTextarea(textareaRef.current, draftWzor, setDraftWzor, snippet);
                  }}
                />
              )}

              {/* Live Test Panel — synchronized with quoteEngine.ts rules */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700 uppercase tracking-wider">
                      <Play className="w-3.5 h-3.5 text-emerald-700" />
                      <span>Podgląd wyliczenia na żywo</span>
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
                        Wynik w kalkulatorze: {formattedCalcResult}
                      </div>
                      <div className="text-[11px] font-mono-num text-slate-500">
                        Przed zaokrągleniem: {liveSimulation.rawValue?.toFixed(4)}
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
                      const isFiranyForcedZero =
                        activeType === 'firany' &&
                        activeStyle !== 'kółka' &&
                        activeStyle !== 'zabki' &&
                        activeStyle !== 'szelki';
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
                      const humanLabel = VARIABLE_LABEL_MAP.get(vKey) ?? vKey;

                      return (
                        <div key={vKey}>
                          <label className="block text-[11px] font-medium text-slate-700 leading-tight mb-0.5">
                            {humanLabel}
                            <span className="block text-[10px] font-mono-num text-slate-400">
                              {vKey}
                              {isForcedZeroFirany && (
                                <span className="ml-1 text-amber-700">(firany = 0)</span>
                              )}
                              {isAutoCzyObszycie && (
                                <span className="ml-1 text-emerald-700">(auto z obszycia)</span>
                              )}
                            </span>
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
                      <span>
                        Automatyczne sprawdzenie poprawności ({validationReport.checkedScenarios}{' '}
                        przypadków)
                      </span>
                    </div>
                    {validationReport.valid &&
                      validationReport.minResult !== null &&
                      validationReport.maxResult !== null && (
                        <span className="text-[11px] font-mono-num text-slate-500">
                          Zakres wyników: {validationReport.minResult.toFixed(2)} –{' '}
                          {validationReport.maxResult.toFixed(2)}
                        </span>
                      )}
                  </div>

                  {validationReport.errors.length > 0 ? (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 space-y-1">
                      {validationReport.errors.map((issue, idx) => (
                        <div key={idx} className="flex items-start gap-1.5 text-xs text-rose-800">
                          <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                          <span>
                            <strong className="font-semibold">{issue.scenario}:</strong>{' '}
                            {issue.message}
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
                            <strong className="font-semibold">{issue.scenario}:</strong>{' '}
                            {issue.message}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Wzór jest poprawny — nie daje błędów ani ujemnych wyników w testach.
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Add Formula Modal — now with full variable chips, functions, and keypad */}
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
            className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Dodaj wzór ({filterType} / {filterStyle === 'zabki' ? 'żabki' : filterStyle})
              </h3>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Do czego służy wzór{' '}
                <span className="font-normal text-slate-500">(wybierz przycisk poniżej)</span>
              </label>
              <input
                type="text"
                required
                value={newNazwa}
                onChange={(e) => setNewNazwa(e.target.value)}
                placeholder="np. ilosc_tkaniny"
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
              <div className="flex flex-wrap gap-1.5">
                {ACTIVE_QUOTE_FORMULA_KEYS.map((key) => {
                  const meta = getFormulaKeyMeta(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setNewNazwa(key)}
                      title={meta.hint}
                      className={`px-2 py-1 text-left rounded-md border transition-colors ${
                        newNazwa === key
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <div className="text-[11px] font-semibold leading-tight">{meta.label}</div>
                      <div
                        className={`text-[10px] font-mono-num leading-tight ${
                          newNazwa === key ? 'text-emerald-100' : 'text-slate-400'
                        }`}
                      >
                        {key}
                      </div>
                    </button>
                  );
                })}
              </div>
              {newNazwa.trim() && !isFormulaKeyUsedByCalculator(newNazwa) && (
                <p className="text-[11px] text-amber-700">
                  Uwaga: ten wzór nie jest bezpośrednio odczytywany przez kalkulator (będzie tylko pomocniczy).
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                Wzór obliczeniowy{' '}
                <span className="font-normal text-slate-500">
                  (użyj kropki w ułamkach, np. 0.5)
                </span>
              </label>
              <textarea
                ref={newTextareaRef}
                rows={3}
                required
                value={newWzor}
                onChange={(e) => setNewWzor(e.target.value)}
                placeholder="(szerokosc + 10) / cm_na_metr"
                className="w-full px-3 py-2 text-sm font-mono-num border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
              {newFormulaValidation && (
                <div className="text-xs">
                  {newFormulaValidation.valid ? (
                    <span className="text-emerald-700 font-medium">
                      ✓ Wzór jest poprawny ({newFormulaValidation.checkedScenarios} testów)
                    </span>
                  ) : (
                    <span className="text-rose-600 font-medium">
                      {newFormulaValidation.blockingError}
                    </span>
                  )}
                </div>
              )}
            </div>

            <ExpressionBuilderTools
              compact
              suggestedVars={suggestedVars}
              activeHint={modalHint}
              onInsert={(snippet, hint) => {
                if (hint) setModalHint(hint);
                insertIntoTextarea(newTextareaRef.current, newWzor, setNewWzor, snippet);
              }}
            />

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="px-4 py-2 text-sm text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg"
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
