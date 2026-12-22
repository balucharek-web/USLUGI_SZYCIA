import { describe, expect, it, beforeEach } from 'vitest';
import {
  SafeMathParser,
  normalizeAndMigrateFormula,
  normalizeFormulaExpression,
  simulateFormulaForCalculator,
  validateFormulaAcrossScenarios,
} from '../safeMathParser';
import {
  calculateSewingQuote,
  formatLineItemQuantity,
  formatPln,
  getEffectiveFormulas,
  odmianaSztuka,
  recalculateLineItem,
} from '../quoteEngine';
import {
  checkFabricBoltLimits,
  EYELET_ROD_OFFSET_CM,
  extractBoltSizeCm,
  getEyeletGatheredRangeCm,
  getTapeGatheredWidthCm,
  isDualPrintCurtainConfig,
  normalizeShorteningServiceName,
  parseReadyMadeDimensions,
  resolveShorteningTier,
  roundToEvenRings,
  usesBottomHemField,
} from '../tailorChecks';
import { restoreSavedLineItem } from '../savedProjectRestore';
import {
  filterAndRankProducts,
  getKolkaColorLabel,
  getTasmaKolkaShortLabel,
  MIN_SEARCH_QUERY_LENGTH,
} from '../productSearch';
import { extractReadyMadeSize, parseStoreReportCsv } from '../csvParser';
import { SEED_READY_MADE_PRODUCTS } from '../../data/readyMadeSeed';
import {
  getCachedStoreFormulas,
  getCachedStoreProducts,
  invalidateAllStoreCaches,
  invalidateStoreFormulasCache,
  invalidateStoreProductsCache,
  setCachedStoreFormulas,
  setCachedStoreProducts,
} from '../storeDataCache';
import {
  SEED_GLOBAL_FORMULAS,
  SEED_STORE_FORMULA_OVERRIDES,
  getStoreServicePricesSeed,
} from '../../data/seedData';
import {
  getCartGrandTotal,
  isSavedCartProject,
  odmianaProjekt,
  restoreCartFromSavedProject,
  serializeCartForFirestore,
} from '../cartHelpers';
import {
  calculatePillowcaseFabricLayout,
  calculatePillowcaseQuote,
  resolvePillowcaseService,
} from '../pillowcaseQuote';
import type {
  CalculationFormula,
  CalculatorFormState,
  CartProjectItem,
  SavedProjectRecord,
  StoreProduct,
} from '../../types/domain';

const GLOBAL_FORMULAS: CalculationFormula[] = SEED_GLOBAL_FORMULAS.map((f) => ({
  ...f,
  scope: 'global',
  active: true,
  updatedBy: 'test_admin',
}));

const STORE_PRODUCTS: StoreProduct[] = [
  ...getStoreServicePricesSeed('store_038').map((p) => ({
    ...p,
    storeId: 'store_038',
    updatedBy: 'test_admin',
  })),
  {
    id: 'prod_fabric_1',
    storeId: 'store_038',
    category: 'zaslony',
    referencja: '45190810',
    ean: '5901234567890',
    opis: 'E TK/MB 138CM SK AULON BRĄZOWY',
    cena: 41.99,
    rozmiar: '138',
    updatedBy: 'test_admin',
  },
  {
    id: 'prod_firana_1',
    storeId: 'store_038',
    category: 'firany',
    referencja: '45210001',
    ean: '5909876543210',
    opis: 'FIR/MB 300CM WOAL BIAŁY',
    cena: 19.5,
    rozmiar: '300',
    updatedBy: 'test_admin',
  },
  {
    id: 'prod_kolka_1',
    storeId: 'store_038',
    category: 'kolkadozaslon',
    referencja: '42758905',
    ean: '5900001112223',
    opis: '8 KÓŁEK DO ZASŁON 35MM MOSIĄDZ MAT',
    cena: 24.99,
    ilosc: 8,
    kolor: 'MOSIĄDZ MAT',
    updatedBy: 'test_admin',
  },
  {
    id: 'prod_tasma_kolka',
    storeId: 'store_038',
    category: 'tasmykolka',
    referencja: '44200100',
    opis: 'TAŚMA USZTYWNIAJĄCA DO KÓŁEK 10CM',
    cena: 4.5,
    rozmiar: '10',
    updatedBy: 'test_admin',
  },
  {
    id: 'prod_tasma_marsz',
    storeId: 'store_038',
    category: 'tasmymarszczace',
    referencja: '44200200',
    opis: 'TAŚMA MARSZCZĄCA 5CM 1:2',
    cena: 3.2,
    rozmiar: '5',
    marszczenie: 2,
    updatedBy: 'test_admin',
  },
  {
    id: 'prod_nici_1',
    storeId: 'store_038',
    category: 'nici',
    referencja: '49000111',
    opis: 'NICI ARENA BRĄZOWE',
    cena: 6.99,
    kolor: 'Brązowy',
    updatedBy: 'test_admin',
  },
];

function makeBaseForm(overrides: Partial<CalculatorFormState> = {}): CalculatorFormState {
  return {
    tryb: 'szycie',
    kierunekSkracania: 'dol',
    selectedFabric: STORE_PRODUCTS.find((p) => p.id === 'prod_fabric_1') || null,
    szerokosc: 200,
    wysokosc: 250,
    iloscZamowienia: 1,
    obszycie: 5,
    obszycieGora: 5,
    szerokoscSzelki: 8,
    wysokoscSzelki: 10,
    wysokoscTunelu: 8,
    kryza: '',
    uwagiKrawcowej: '',
    zawieszenie: 'gora',
    pomiarKolka: 'gora',
    selectedKolka: STORE_PRODUCTS.find((p) => p.id === 'prod_kolka_1') || null,
    selectedTasmaKolka: STORE_PRODUCTS.find((p) => p.id === 'prod_tasma_kolka') || null,
    selectedTasmaMarszczaca: STORE_PRODUCTS.find((p) => p.id === 'prod_tasma_marsz') || null,
    selectedNici: [],
    ...overrides,
  };
}

describe('SafeMathParser & formula migration', () => {
  it('evaluates arithmetic with proper precedence, parentheses, unary minus, and sqrt', () => {
    const parser = new SafeMathParser({ a: 10, b: 3 });
    expect(parser.evaluate('2 + 3 * 4')).toBe(14);
    expect(parser.evaluate('(2 + 3) * 4')).toBe(20);
    expect(parser.evaluate('-a + b * 2')).toBe(-4);
    expect(parser.evaluate('sqrt(16) + 2^3')).toBe(12);
    expect(parser.evaluate('((a + 2) / 4);')).toBe(3);
  });

  it('migrates legacy PHP formula tokens cleanly', () => {
    expect(normalizeAndMigrateFormula('(szerokosc * (8/1.4)) / 100;')).toBe(
      '(szerokosc * kolka_na_metr) / cm_na_metr'
    );
    expect(normalizeAndMigrateFormula('IloscKolek / ilosc')).toBe(
      'IloscKolek / ilosc_w_paczce'
    );
  });

  it('rejects unsafe or invalid expressions', () => {
    const parser = new SafeMathParser({ szerokosc: 200 });
    expect(() => parser.evaluate('10 / 0')).toThrow('Dzielenie przez zero');
    expect(() => parser.evaluate('2 ^ 25')).toThrow('Zbyt duży wykładnik potęgi');
    expect(() => parser.evaluate('unknown_var + 1')).toThrow('Nieznana zmienna');
    expect(() => parser.evaluate('1 + '.repeat(200) + '1')).toThrow('limit 500 znaków');
    expect(() => parser.evaluate('sqrt(-9)')).toThrow('ujemnej');
  });

  it('respects algebraic precedence for unary minus/plus and exponentiation', () => {
    const parser = new SafeMathParser({ a: 2, b: 3 });
    expect(parser.evaluate('-2^2')).toBe(-4);
    expect(parser.evaluate('(-2)^2')).toBe(4);
    expect(parser.evaluate('2^-3')).toBeCloseTo(0.125, 10);
    expect(parser.evaluate('2^-3^2')).toBeCloseTo(Math.pow(2, -9), 10);
    expect(parser.evaluate('-2 * 3')).toBe(-6);
    expect(parser.evaluate('2 * -3 + 4')).toBe(-2);
    expect(parser.evaluate('--5')).toBe(5);
    expect(parser.evaluate('+5 + (+a)')).toBe(7);
    expect(parser.evaluate('2 * +b')).toBe(6);
    expect(parser.evaluate('2^-3 * 8')).toBeCloseTo(1, 10);
  });

  it('evaluates discrete tailoring math functions (ceil, floor, round, even, min, max, abs) and enforces arity', () => {
    const parser = new SafeMathParser({ szerokosc: 140, wysokosc: 250 });
    expect(parser.evaluate('ceil(1.2)')).toBe(2);
    expect(parser.evaluate('floor(1.8)')).toBe(1);
    expect(parser.evaluate('round(2.5)')).toBe(3);
    expect(parser.evaluate('even(szerokosc * 6 / 100)')).toBe(8);
    expect(parser.evaluate('even(9)')).toBe(10);
    expect(parser.evaluate('abs(-12.5)')).toBe(12.5);
    expect(parser.evaluate('min(10, 4, 7)')).toBe(4);
    expect(parser.evaluate('max(even(szerokosc * 6 / 100), 10)')).toBe(10);

    expect(() => parser.evaluate('sqrt(4, 9)')).toThrow('dokładnie 1 argumentu');
    expect(() => parser.evaluate('ceil()')).toThrow('wymaga argumentów');
    expect(() => parser.evaluate('min(5)')).toThrow('co najmniej 2 argumentów');
    expect(() => parser.evaluate('max(1, )')).toThrow('Brak argumentu');
    expect(() => parser.evaluate('2(szerokosc)')).toThrow('Brak operatora');
    expect(() => parser.evaluate('()')).toThrow('Puste nawiasy');
  });

  it('detects Polish decimal commas and preserves exact user math during non-destructive normalization', () => {
    const parser = new SafeMathParser({ szerokosc: 200 });
    expect(() => parser.evaluate('szerokosc * 1,5')).toThrow('użyj kropki (1.5)');
    expect(() => parser.evaluate('ceil(1,5)')).toThrow('użyj kropki');

    // Non-destructive normalization does NOT silently rewrite 8/1.4 (+5% drift) or /100
    expect(normalizeFormulaExpression('  (szerokosc * (8 / 1.4)) / 100;  ')).toBe(
      '(szerokosc * (8 / 1.4)) / 100'
    );
  });

  it('synchronizes configurator simulator with calculator rules and runs multi-scenario validation', () => {
    const baseVars = {
      szerokosc: 140,
      wysokosc: 250,
      obszycie: 5,
      cm_na_metr: 100,
      kolka_na_metr: 6,
      ilosc_w_paczce: 8,
    };

    // Kółka: 140 * 6 / 100 = 8.4 raw -> 8 even rings (1 pack) in calculator
    const simRings = simulateFormulaForCalculator({
      expr: '(szerokosc / cm_na_metr) * kolka_na_metr',
      typ: 'zasłony',
      styl: 'kółka',
      formulaKey: 'ilosc_kolek',
      testVars: baseVars,
    });
    expect(simRings.ok).toBe(true);
    expect(simRings.rawValue).toBeCloseTo(8.4, 4);
    expect(simRings.calculatorValue).toBe(8);
    expect(simRings.impliedPacks).toBe(1);

    // Kółka measured from rod keeps the exact same height (no +3 cm added)
    const simRod = simulateFormulaForCalculator({
      expr: '(wysokosc + 15 + obszycie * 2) / cm_na_metr',
      typ: 'zasłony',
      styl: 'kółka',
      formulaKey: 'ilosc_tkaniny',
      testVars: baseVars,
      pomiarKolka: 'drazek',
    });
    expect(simRod.calculatorValue).toBeCloseTo(2.75, 2);

    // All Firany styles now respect obszycie (0 = ołowianka, >0 = bottom hem) and compute czy_obszycie automatically
    const simFiranaWithHem = simulateFormulaForCalculator({
      expr: '(szerokosc + obszycie * 2) / cm_na_metr',
      typ: 'firany',
      styl: 'taśma',
      formulaKey: 'ilosc_tkaniny',
      testVars: baseVars,
    });
    expect(simFiranaWithHem.calculatorValue).toBeCloseTo(1.5, 2);
    expect(simFiranaWithHem.effectiveVars.czy_obszycie).toBe(1);

    const simFiranaOlowianka = simulateFormulaForCalculator({
      expr: '(szerokosc + czy_obszycie * 10) / cm_na_metr',
      typ: 'firany',
      styl: 'tunel',
      formulaKey: 'szycie_proste',
      testVars: { ...baseVars, obszycie: 0 },
    });
    expect(simFiranaOlowianka.calculatorValue).toBeCloseTo(1.4, 2);
    expect(simFiranaOlowianka.effectiveVars.czy_obszycie).toBe(0);

    // Multi-scenario validation warns on division by zero at boundary and on negative outputs
    const divZeroReport = validateFormulaAcrossScenarios({
      expr: '100 / szerokosc',
      typ: 'zasłony',
      styl: 'kółka',
      testVars: baseVars,
    });
    expect(divZeroReport.valid).toBe(true);
    expect(divZeroReport.warnings.some((w) => w.message.includes('Dzielenie przez zero'))).toBe(true);

    const negReport = validateFormulaAcrossScenarios({
      expr: '(wysokosc - 200) / cm_na_metr',
      typ: 'zasłony',
      styl: 'taśma',
      testVars: baseVars,
    });
    expect(negReport.warnings.some((w) => w.message.includes('Wynik ujemny'))).toBe(true);
  });
});

describe('calculateSewingQuote', () => {
  it('calculates Zasłony on Kółka including rings, packs, punching, and optional threads', () => {
    const form = makeBaseForm({
      selectedNici: [
        {
          id: 'prod_nici_1',
          referencja: '49000111',
          opis: 'NICI ARENA BRĄZOWE',
          kolor: 'Brązowy',
          cena: 6.99,
          qty: 2,
        },
      ],
    });

    const out = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Kółka',
      form,
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });

    expect(out.warnings).toEqual([]);
    const byType = new Map(out.items.map((i) => [i.rowType, i]));
    expect(byType.has('tkanina')).toBe(true);
    expect(byType.has('szycie')).toBe(true);
    expect(byType.has('wszycie_tasmy')).toBe(true);
    expect(byType.has('tasma')).toBe(true);
    expect(byType.has('kolka')).toBe(true);
    expect(byType.has('wbijanie_kolek')).toBe(true);
    expect(byType.has('nici')).toBe(true);

    const kolka = byType.get('kolka')!;
    expect(kolka.ilosc).toBe(12); // 200cm / 100 * 6 = 12 rings
    expect(kolka.opakowania).toBe(2); // ceil(12 / 8) = 2 packs
    expect(kolka.suma).toBe(49.98); // 2 * 24.99
    expect(formatLineItemQuantity(kolka)).toBe('12 szt (2 opak.)');

    const wbijanie = byType.get('wbijanie_kolek')!;
    expect(wbijanie.ilosc).toBe(12);
    expect(wbijanie.suma).toBe(120);

    const nici = byType.get('nici')!;
    expect(nici.suma).toBe(13.98);

    const sumCheck = Number(out.items.reduce((acc, i) => acc + i.suma, 0).toFixed(2));
    expect(out.totalAmount).toBe(sumCheck);
  });

  it('scales material and labor linearly when ordering multiple pieces', () => {
    const single = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Taśma',
      form: makeBaseForm({ iloscZamowienia: 1 }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    const triple = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Taśma',
      form: makeBaseForm({ iloscZamowienia: 3 }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });

    expect(triple.items.length).toBe(single.items.length);
    for (let i = 0; i < single.items.length; i++) {
      expect(triple.items[i].ilosc).toBeCloseTo(single.items[i].ilosc * 3, 2);
    }
    const tripleSum = Number(triple.items.reduce((acc, i) => acc + i.suma, 0).toFixed(2));
    expect(triple.totalAmount).toBe(tripleSum);
    expect(Math.abs(triple.totalAmount - single.totalAmount * 3)).toBeLessThanOrEqual(0.02);
  });

  it('calculates Szelki, Żabki, Tunel and Firany without warnings', () => {
    const styles = ['Szelki', 'Żabki', 'Tunel'] as const;
    for (const style of styles) {
      const out = calculateSewingQuote({
        type: 'Firany',
        style,
        form: makeBaseForm({
          selectedFabric: STORE_PRODUCTS.find((p) => p.id === 'prod_firana_1') || null,
        }),
        products: STORE_PRODUCTS,
        globalFormulas: GLOBAL_FORMULAS,
        storeFormulas: [],
      });
      expect(out.warnings).toEqual([]);
      expect(out.items.length).toBeGreaterThanOrEqual(2);
      expect(out.totalAmount).toBeGreaterThan(0);
    }
  });

  it('calculates Zasłony · Żabki and warns when hem fields are empty or zero', () => {
    const withHems = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Żabki',
      form: makeBaseForm({
        szerokosc: 150,
        wysokosc: 250,
        obszycie: 5,
        obszycieGora: 5,
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(withHems.warnings).toEqual([]);
    expect(withHems.formulaResults.ilosc_tkaniny).toBeCloseTo(2.7, 5);
    expect(withHems.formulaResults.szycie_proste).toBeCloseTo(8.6, 5);

    const missingBoth = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Żabki',
      form: makeBaseForm({
        szerokosc: 150,
        wysokosc: 250,
        obszycie: '',
        obszycieGora: '',
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(missingBoth.warnings).toHaveLength(1);
    expect(missingBoth.warnings[0]).toContain('dolnego ani górnego');

    const missingBottom = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Żabki',
      form: makeBaseForm({
        szerokosc: 150,
        wysokosc: 250,
        obszycie: 0,
        obszycieGora: 5,
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(missingBottom.warnings).toHaveLength(1);
    expect(missingBottom.warnings[0]).toContain('obszycia dolnego');

    const missingTop = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Żabki',
      form: makeBaseForm({
        szerokosc: 150,
        wysokosc: 250,
        obszycie: 5,
        obszycieGora: '',
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(missingTop.warnings).toHaveLength(1);
    expect(missingTop.warnings[0]).toContain('obszycia górnego');
  });

  it('calculates Zasłony · Szelki with even loop count for both height origins', () => {
    const gora = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Szelki',
      form: makeBaseForm({
        szerokosc: 140,
        wysokosc: 250,
        obszycie: 5,
        szerokoscSzelki: 5,
        wysokoscSzelki: 10,
        zawieszenie: 'gora',
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(gora.warnings).toEqual([]);
    expect(gora.formulaResults.ilosc_tkaniny).toBeCloseTo(2.75, 5);
    expect(gora.formulaResults.szycie_proste).toBeCloseTo(6.5, 5);
    expect(gora.formulaResults.ilosc_szelek).toBe(8);
    expect(gora.items.find((i) => i.rowType === 'szelki')?.ilosc).toBe(8);

    const dol = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Szelki',
      form: makeBaseForm({
        szerokosc: 140,
        wysokosc: 250,
        obszycie: 5,
        szerokoscSzelki: 5,
        wysokoscSzelki: 10,
        zawieszenie: 'dol',
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(dol.warnings).toEqual([]);
    expect(dol.formulaResults.ilosc_tkaniny).toBeCloseTo(2.85, 5);
    expect(dol.formulaResults.szycie_proste).toBeCloseTo(6.7, 5);
    expect(dol.formulaResults.ilosc_szelek).toBe(8);
    expect(dol.items.find((i) => i.rowType === 'szelki')?.ilosc).toBe(8);
  });

  it('gives store formula overrides precedence over global formulas', () => {
    const storeOverrides: CalculationFormula[] = SEED_STORE_FORMULA_OVERRIDES.store_038.map((f) => ({
      ...f,
      scope: 'store',
      storeId: 'store_038',
      updatedBy: 'test_admin',
    }));

    const effective = getEffectiveFormulas('Zasłony', 'Taśma', GLOBAL_FORMULAS, storeOverrides);
    const fabricFormula = effective.get('ilosc_tkaniny');
    expect(fabricFormula?.scope).toBe('store');
    expect(fabricFormula?.id).toBe('sf_zaslony_tasma_ilosc_tkaniny');
  });

  it('calculates Zasłony · Taśma using flat width without double-multiplying gathering ratio, normalizes legacy store_038 overrides, and warns on missing hem or tape', () => {
    const legacyOverrides: CalculationFormula[] = [
      {
        id: 'sf_zaslony_tasma_ilosc_tkaniny',
        scope: 'store',
        storeId: 'store_038',
        typ: 'zasłony',
        styl: 'taśma',
        nazwa: 'ilosc_tkaniny',
        wzor: '(wysokosc + (obszycie * 2) + rozmiar_tasma) / cm_na_metr',
        active: true,
        updatedBy: 'legacy_seed',
      },
      {
        id: 'sf_zaslony_tasma_szycie_proste',
        scope: 'store',
        storeId: 'store_038',
        typ: 'zasłony',
        styl: 'taśma',
        nazwa: 'szycie_proste',
        wzor: '(((wysokosc + rozmiar_tasma + (obszycie * 2)) * 2) + (szerokosc * marszczenie_tasma)) / cm_na_metr',
        active: true,
        updatedBy: 'legacy_seed',
      },
      {
        id: 'sf_zaslony_tasma_tasma_marszczaca',
        scope: 'store',
        storeId: 'store_038',
        typ: 'zasłony',
        styl: 'taśma',
        nazwa: 'tasma_marszczaca',
        wzor: '((szerokosc * marszczenie_tasma) + 10) / cm_na_metr',
        active: true,
        updatedBy: 'legacy_seed',
      },
      {
        id: 'sf_zaslony_tasma_wszycie_tasmy',
        scope: 'store',
        storeId: 'store_038',
        typ: 'zasłony',
        styl: 'taśma',
        nazwa: 'wszycie_tasmy',
        wzor: '((szerokosc * marszczenie_tasma) * 2) / cm_na_metr',
        active: true,
        updatedBy: 'legacy_seed',
      },
    ];

    const tape5cm = STORE_PRODUCTS.find((p) => p.category === 'tasmymarszczace')!;
    const out = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Taśma',
      form: makeBaseForm({
        szerokosc: 140,
        wysokosc: 250,
        obszycie: 5,
        zawieszenie: 'gora',
        selectedTasmaMarszczaca: { ...tape5cm, rozmiar: '5', marszczenie: 2 },
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: legacyOverrides,
    });

    expect(out.warnings).toEqual([]);
    expect(out.formulaResults.ilosc_tkaniny).toBeCloseTo(2.65, 5);
    expect(out.formulaResults.szycie_proste).toBeCloseTo(6.8, 5);
    expect(out.formulaResults.wszycie_tasmy).toBeCloseTo(3.0, 5);
    expect(out.formulaResults.tasma_marszczaca).toBeCloseTo(1.5, 5);

    const outMissing = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Taśma',
      form: makeBaseForm({
        szerokosc: 140,
        wysokosc: 250,
        obszycie: '',
        selectedTasmaMarszczaca: null,
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: legacyOverrides,
    });

    expect(outMissing.warnings.some((w) => w.includes('obszycia dolnego'))).toBe(true);
    expect(outMissing.warnings.some((w) => w.includes('taśmy marszczącej'))).toBe(true);

    expect(getTapeGatheredWidthCm(140, 2)).toBe(70);
    expect(getTapeGatheredWidthCm(150, 1.5)).toBe(100);
    expect(getTapeGatheredWidthCm(0, 2)).toBe(0);
  });

  it('calculates Firany · Kółka using flat width, supports optional bottom hem (0 = ołowianka), and normalizes legacy Firestore formulas', () => {
    const firana300 = STORE_PRODUCTS.find((p) => p.category === 'firany' && p.rozmiar === '300')!;
    const legacyFiranyKolka: CalculationFormula[] = [
      { id: 'old_1', scope: 'global', typ: 'firany', styl: 'kółka', nazwa: 'ilosc_tkaniny', wzor: '((szerokosc * 2) + 10) / cm_na_metr', active: true, updatedBy: 'u' },
      { id: 'old_2', scope: 'global', typ: 'firany', styl: 'kółka', nazwa: 'tasma_marszczaca', wzor: '((szerokosc * 2) + 10) / cm_na_metr', active: true, updatedBy: 'u' },
      { id: 'old_3', scope: 'global', typ: 'firany', styl: 'kółka', nazwa: 'ilosc_kolek', wzor: '((szerokosc * 2) / cm_na_metr) * kolka_na_metr', active: true, updatedBy: 'u' },
      { id: 'old_4', scope: 'global', typ: 'firany', styl: 'kółka', nazwa: 'ilosc_paczek_kolek', wzor: '(((szerokosc * 2) / cm_na_metr) * kolka_na_metr) / ilosc_w_paczce', active: true, updatedBy: 'u' },
      { id: 'old_5', scope: 'global', typ: 'firany', styl: 'kółka', nazwa: 'wszycie_tasmy', wzor: '((szerokosc + 10) * 2) / cm_na_metr', active: true, updatedBy: 'u' },
      { id: 'old_6', scope: 'global', typ: 'firany', styl: 'kółka', nazwa: 'szycie_proste', wzor: '((wysokosc + 15) * 2) / cm_na_metr', active: true, updatedBy: 'u' },
    ];

    for (const formulaSet of [GLOBAL_FORMULAS, legacyFiranyKolka]) {
      const olowianka = calculateSewingQuote({
        type: 'Firany',
        style: 'Kółka',
        form: makeBaseForm({
          selectedFabric: firana300,
          szerokosc: 300,
          wysokosc: 250,
          obszycie: 0,
        }),
        products: STORE_PRODUCTS,
        globalFormulas: formulaSet,
        storeFormulas: [],
      });

      expect(olowianka.warnings).toEqual([]);
      expect(olowianka.formulaResults.ilosc_tkaniny).toBeCloseTo(3.1, 5);
      expect(olowianka.formulaResults.tasma_marszczaca).toBeCloseTo(3.1, 5);
      expect(olowianka.formulaResults.wszycie_tasmy).toBeCloseTo(6.2, 5);
      expect(olowianka.formulaResults.ilosc_kolek).toBe(18);
      expect(olowianka.formulaResults.ilosc_paczek_kolek).toBe(3);
      expect(olowianka.formulaResults.szycie_proste).toBeCloseTo(5.3, 5);

      const withHem = calculateSewingQuote({
        type: 'Firany',
        style: 'Kółka',
        form: makeBaseForm({
          selectedFabric: firana300,
          szerokosc: 300,
          wysokosc: 250,
          obszycie: 5,
        }),
        products: STORE_PRODUCTS,
        globalFormulas: formulaSet,
        storeFormulas: [],
      });

      expect(withHem.warnings).toEqual([]);
      expect(withHem.formulaResults.ilosc_tkaniny).toBeCloseTo(3.1, 5);
      expect(withHem.formulaResults.wszycie_tasmy).toBeCloseTo(6.2, 5);
      expect(withHem.formulaResults.szycie_proste).toBeCloseTo(8.6, 5);
    }

    expect(isDualPrintCurtainConfig('Firany', 'Kółka', 'szycie')).toBe(true);
    expect(isDualPrintCurtainConfig('Firany', 'Tunel', 'szycie')).toBe(true);
    expect(isDualPrintCurtainConfig('Firany', 'Taśma', 'szycie')).toBe(true);
    expect(isDualPrintCurtainConfig('Firany', 'Kółka', 'skracanie')).toBe(false);
    expect(usesBottomHemField('Firany', 'Kółka', 'szycie')).toBe(true);
    expect(usesBottomHemField('Firany', 'Tunel', 'szycie')).toBe(true);
    expect(usesBottomHemField('Firany', 'Taśma', 'szycie')).toBe(true);
    expect(usesBottomHemField('Firany', 'Kółka', 'skracanie')).toBe(false);

    const boltWarning = checkFabricBoltLimits({
      type: 'Firany',
      style: 'Kółka',
      form: makeBaseForm({
        selectedFabric: firana300,
        szerokosc: 300,
        wysokosc: 285,
        obszycie: 5,
      }),
    });
    expect(boltWarning?.severity).toBe('warning');
    expect(boltWarning?.requiredCm).toBe(305);
  });

  it('calculates Firany · Żabki using flat width, supports optional bottom hem (0 = ołowianka), and normalizes legacy Firestore formulas', () => {
    const firana300 = STORE_PRODUCTS.find((p) => p.category === 'firany' && p.rozmiar === '300')!;
    const legacyFiranyZabki: CalculationFormula[] = [
      { id: 'old_z1', scope: 'global', typ: 'firany', styl: 'zabki', nazwa: 'ilosc_tkaniny', wzor: '((szerokosc * 2) + 10) / cm_na_metr', active: true, updatedBy: 'u' },
      { id: 'old_z2', scope: 'global', typ: 'firany', styl: 'zabki', nazwa: 'szycie_proste', wzor: '(((wysokosc + (2 * obszycieGora)) * 2) + (szerokosc * 2) + 10) / cm_na_metr', active: true, updatedBy: 'u' },
    ];

    for (const formulaSet of [GLOBAL_FORMULAS, legacyFiranyZabki]) {
      const olowianka = calculateSewingQuote({
        type: 'Firany',
        style: 'Żabki',
        form: makeBaseForm({
          selectedFabric: firana300,
          szerokosc: 400,
          wysokosc: 250,
          obszycieGora: 5,
          obszycie: 0,
        }),
        products: STORE_PRODUCTS,
        globalFormulas: formulaSet,
        storeFormulas: [],
      });

      expect(olowianka.warnings).toEqual([]);
      expect(olowianka.formulaResults.ilosc_tkaniny).toBeCloseTo(4.1, 5);
      expect(olowianka.formulaResults.szycie_proste).toBeCloseTo(9.3, 5);

      const withHem = calculateSewingQuote({
        type: 'Firany',
        style: 'Żabki',
        form: makeBaseForm({
          selectedFabric: firana300,
          szerokosc: 400,
          wysokosc: 250,
          obszycieGora: 5,
          obszycie: 5,
        }),
        products: STORE_PRODUCTS,
        globalFormulas: formulaSet,
        storeFormulas: [],
      });

      expect(withHem.warnings).toEqual([]);
      expect(withHem.formulaResults.ilosc_tkaniny).toBeCloseTo(4.1, 5);
      expect(withHem.formulaResults.szycie_proste).toBeCloseTo(13.6, 5);
    }

    expect(isDualPrintCurtainConfig('Firany', 'Żabki', 'szycie')).toBe(true);
    expect(isDualPrintCurtainConfig('Firany', 'Tunel', 'szycie')).toBe(true);
    expect(usesBottomHemField('Firany', 'Żabki', 'szycie')).toBe(true);
    expect(usesBottomHemField('Firany', 'Tunel', 'szycie')).toBe(true);

    const boltWarning = checkFabricBoltLimits({
      type: 'Firany',
      style: 'Żabki',
      form: makeBaseForm({
        selectedFabric: firana300,
        szerokosc: 400,
        wysokosc: 285,
        obszycieGora: 5,
        obszycie: 5,
      }),
    });
    expect(boltWarning?.severity).toBe('warning');
    expect(boltWarning?.requiredCm).toBe(305);
  });

  it('calculates Firany · Szelki using flat width, body height, and optional bottom hem (0 = ołowianka), and normalizes legacy global and Mikołów formulas', () => {
    const firana300 = STORE_PRODUCTS.find((p) => p.category === 'firany' && p.rozmiar === '300')!;
    const legacyGlobalSzelki: CalculationFormula[] = [
      { id: 'old_s1', scope: 'global', typ: 'firany', styl: 'szelki', nazwa: 'ilosc_tkaniny', wzor: '((wysokosc - (typ * wysokosc_szelki)) + ((2 * wysokosc_szelki) + 5)) / cm_na_metr', active: true, updatedBy: 'u' },
      { id: 'old_s2', scope: 'global', typ: 'firany', styl: 'szelki', nazwa: 'szycie_proste', wzor: '((wysokosc * 2) + ((szerokosc + 10) * 2)) / cm_na_metr', active: true, updatedBy: 'u' },
      { id: 'old_s3', scope: 'global', typ: 'firany', styl: 'szelki', nazwa: 'ilosc_szelek', wzor: '(szerokosc / cm_na_metr) * kolka_na_metr', active: true, updatedBy: 'u' },
    ];
    const legacyMikolowSzelki: CalculationFormula[] = [
      { id: 'sf_firany_szelki_szycie_proste', scope: 'store', storeId: 'store_038', typ: 'firany', styl: 'szelki', nazwa: 'szycie_proste', wzor: '((wysokosc * 2) + ((szerokosc + 10) * 3)) / cm_na_metr', active: true, updatedBy: 'u' },
    ];

    for (const [gf, sf] of [
      [GLOBAL_FORMULAS, []],
      [legacyGlobalSzelki, []],
      [legacyGlobalSzelki, legacyMikolowSzelki],
    ] as [CalculationFormula[], CalculationFormula[]][]) {
      const olowianka = calculateSewingQuote({
        type: 'Firany',
        style: 'Szelki',
        form: makeBaseForm({
          selectedFabric: firana300,
          szerokosc: 200,
          wysokosc: 250,
          szerokoscSzelki: 5,
          wysokoscSzelki: 10,
          zawieszenie: 'gora',
          obszycie: 0,
        }),
        products: STORE_PRODUCTS,
        globalFormulas: gf,
        storeFormulas: sf,
      });

      expect(olowianka.warnings).toEqual([]);
      expect(olowianka.formulaResults.ilosc_tkaniny).toBeCloseTo(2.1, 5);
      expect(olowianka.formulaResults.ilosc_szelek).toBe(12);
      expect(olowianka.formulaResults.szycie_proste).toBeCloseTo(4.8, 5);

      const withHem = calculateSewingQuote({
        type: 'Firany',
        style: 'Szelki',
        form: makeBaseForm({
          selectedFabric: firana300,
          szerokosc: 200,
          wysokosc: 250,
          szerokoscSzelki: 5,
          wysokoscSzelki: 10,
          zawieszenie: 'gora',
          obszycie: 5,
        }),
        products: STORE_PRODUCTS,
        globalFormulas: gf,
        storeFormulas: sf,
      });

      expect(withHem.warnings).toEqual([]);
      expect(withHem.formulaResults.ilosc_tkaniny).toBeCloseTo(2.1, 5);
      expect(withHem.formulaResults.szycie_proste).toBeCloseTo(7.1, 5);
    }

    const wide = calculateSewingQuote({
      type: 'Firany',
      style: 'Szelki',
      form: makeBaseForm({
        selectedFabric: firana300,
        szerokosc: 500,
        wysokosc: 250,
        szerokoscSzelki: 5,
        wysokoscSzelki: 10,
        zawieszenie: 'dol',
        obszycie: 0,
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(wide.formulaResults.ilosc_tkaniny).toBeCloseTo(5.1, 5);
    expect(wide.formulaResults.szycie_proste).toBeCloseTo(5.0, 5);
    expect(wide.formulaResults.ilosc_szelek).toBe(30);

    expect(isDualPrintCurtainConfig('Firany', 'Szelki', 'szycie')).toBe(true);
    expect(usesBottomHemField('Firany', 'Szelki', 'szycie')).toBe(true);

    const boltWarning = checkFabricBoltLimits({
      type: 'Firany',
      style: 'Szelki',
      form: makeBaseForm({
        selectedFabric: firana300,
        szerokosc: 200,
        wysokosc: 295,
        wysokoscSzelki: 0,
        zawieszenie: 'dol',
        obszycie: 5,
      }),
    });
    expect(boltWarning?.severity).toBe('warning');
    expect(boltWarning?.requiredCm).toBe(305);
  });

  it('calculates Firany · Taśma using flat width and optional bottom hem (0 = ołowianka), and normalizes legacy global and Mikołów formulas', () => {
    const firana300 = STORE_PRODUCTS.find((p) => p.category === 'firany' && p.rozmiar === '300')!;
    const tape5cm = STORE_PRODUCTS.find((p) => p.category === 'tasmymarszczace')!;
    const legacyGlobalTasma: CalculationFormula[] = [
      { id: 'old_t1', scope: 'global', typ: 'firany', styl: 'taśma', nazwa: 'ilosc_tkaniny', wzor: '((szerokosc * marszczenie_tasma) + 10) / cm_na_metr', active: true, updatedBy: 'u' },
      { id: 'old_t2', scope: 'global', typ: 'firany', styl: 'taśma', nazwa: 'tasma_marszczaca', wzor: '((szerokosc * marszczenie_tasma) + 10) / cm_na_metr', active: true, updatedBy: 'u' },
      { id: 'old_t3', scope: 'global', typ: 'firany', styl: 'taśma', nazwa: 'wszycie_tasmy', wzor: '(((szerokosc * marszczenie_tasma) + 10) * 2) / cm_na_metr', active: true, updatedBy: 'u' },
      { id: 'old_t4', scope: 'global', typ: 'firany', styl: 'taśma', nazwa: 'szycie_proste', wzor: '((wysokosc + (rozmiar_tasma * 2)) * 2) / cm_na_metr', active: true, updatedBy: 'u' },
    ];
    const legacyMikolowTasma: CalculationFormula[] = [
      { id: 'sf_firany_tasma_szycie_proste', scope: 'store', storeId: 'store_038', typ: 'firany', styl: 'taśma', nazwa: 'szycie_proste', wzor: '((wysokosc + rozmiar_tasma) * 2) / cm_na_metr', active: true, updatedBy: 'u' },
      { id: 'sf_firany_tasma_wszycie_tasmy', scope: 'store', storeId: 'store_038', typ: 'firany', styl: 'taśma', nazwa: 'wszycie_tasmy', wzor: '(szerokosc * 2) / cm_na_metr', active: true, updatedBy: 'u' },
    ];

    for (const [gf, sf, expectedOlowSzycie, expectedHemSzycie] of [
      [GLOBAL_FORMULAS, [], 5.2, 8.5],
      [legacyGlobalTasma, [], 5.2, 8.5],
      [legacyGlobalTasma, legacyMikolowTasma, 5.1, 8.4],
    ] as [CalculationFormula[], CalculationFormula[], number, number][]) {
      const olowianka = calculateSewingQuote({
        type: 'Firany',
        style: 'Taśma',
        form: makeBaseForm({
          selectedFabric: firana300,
          selectedTasmaMarszczaca: { ...tape5cm, rozmiar: '5', marszczenie: 2 },
          szerokosc: 300,
          wysokosc: 250,
          obszycie: 0,
        }),
        products: STORE_PRODUCTS,
        globalFormulas: gf,
        storeFormulas: sf,
      });

      expect(olowianka.warnings).toEqual([]);
      expect(olowianka.formulaResults.ilosc_tkaniny).toBeCloseTo(3.1, 5);
      expect(olowianka.formulaResults.tasma_marszczaca).toBeCloseTo(3.1, 5);
      expect(olowianka.formulaResults.wszycie_tasmy).toBeCloseTo(6.2, 5);
      expect(olowianka.formulaResults.szycie_proste).toBeCloseTo(expectedOlowSzycie, 5);

      const withHem = calculateSewingQuote({
        type: 'Firany',
        style: 'Taśma',
        form: makeBaseForm({
          selectedFabric: firana300,
          selectedTasmaMarszczaca: { ...tape5cm, rozmiar: '5', marszczenie: 2 },
          szerokosc: 300,
          wysokosc: 250,
          obszycie: 5,
        }),
        products: STORE_PRODUCTS,
        globalFormulas: gf,
        storeFormulas: sf,
      });

      expect(withHem.warnings).toEqual([]);
      expect(withHem.formulaResults.ilosc_tkaniny).toBeCloseTo(3.1, 5);
      expect(withHem.formulaResults.wszycie_tasmy).toBeCloseTo(6.2, 5);
      expect(withHem.formulaResults.szycie_proste).toBeCloseTo(expectedHemSzycie, 5);
    }

    expect(isDualPrintCurtainConfig('Firany', 'Taśma', 'szycie')).toBe(true);
    expect(isDualPrintCurtainConfig('Firany', 'Taśma', 'skracanie')).toBe(false);
    expect(usesBottomHemField('Firany', 'Taśma', 'szycie')).toBe(true);
    expect(usesBottomHemField('Firany', 'Taśma', 'skracanie')).toBe(false);

    const boltWarning = checkFabricBoltLimits({
      type: 'Firany',
      style: 'Taśma',
      form: makeBaseForm({
        selectedFabric: firana300,
        selectedTasmaMarszczaca: { ...tape5cm, rozmiar: '5', marszczenie: 2 },
        szerokosc: 300,
        wysokosc: 290,
        zawieszenie: 'gora',
        obszycie: 5,
      }),
    });
    expect(boltWarning?.severity).toBe('warning');
    expect(boltWarning?.requiredCm).toBe(305);
  });

  it('calculates Firany · Tunel using flat width and optional bottom hem (0 = ołowianka), and normalizes legacy Firestore formulas', () => {
    const firana300 = STORE_PRODUCTS.find((p) => p.category === 'firany' && p.rozmiar === '300')!;
    const legacyFiranyTunel: CalculationFormula[] = [
      { id: 'old_tu1', scope: 'global', typ: 'firany', styl: 'tunel', nazwa: 'ilosc_tkaniny', wzor: '(szerokosc + 10) / cm_na_metr', active: true, updatedBy: 'u' },
      { id: 'old_tu2', scope: 'global', typ: 'firany', styl: 'tunel', nazwa: 'szycie_proste', wzor: '(((wysokosc + (wysokosc_tunelu * 2)) * 2) + (szerokosc + 10)) / cm_na_metr', active: true, updatedBy: 'u' },
    ];

    for (const formulaSet of [GLOBAL_FORMULAS, legacyFiranyTunel]) {
      const olowianka = calculateSewingQuote({
        type: 'Firany',
        style: 'Tunel',
        form: makeBaseForm({
          selectedFabric: firana300,
          szerokosc: 300,
          wysokosc: 250,
          wysokoscTunelu: 8,
          obszycie: 0,
        }),
        products: STORE_PRODUCTS,
        globalFormulas: formulaSet,
        storeFormulas: [],
      });

      expect(olowianka.warnings).toEqual([]);
      expect(olowianka.formulaResults.ilosc_tkaniny).toBeCloseTo(3.1, 5);
      expect(olowianka.formulaResults.szycie_proste).toBeCloseTo(8.42, 5);

      const withHem = calculateSewingQuote({
        type: 'Firany',
        style: 'Tunel',
        form: makeBaseForm({
          selectedFabric: firana300,
          szerokosc: 300,
          wysokosc: 250,
          wysokoscTunelu: 8,
          obszycie: 5,
        }),
        products: STORE_PRODUCTS,
        globalFormulas: formulaSet,
        storeFormulas: [],
      });

      expect(withHem.warnings).toEqual([]);
      expect(withHem.formulaResults.ilosc_tkaniny).toBeCloseTo(3.1, 5);
      expect(withHem.formulaResults.szycie_proste).toBeCloseTo(11.72, 5);
    }

    expect(isDualPrintCurtainConfig('Firany', 'Tunel', 'szycie')).toBe(true);
    expect(isDualPrintCurtainConfig('Firany', 'Tunel', 'skracanie')).toBe(false);
    expect(usesBottomHemField('Firany', 'Tunel', 'szycie')).toBe(true);
    expect(usesBottomHemField('Firany', 'Tunel', 'skracanie')).toBe(false);

    const boltWarning = checkFabricBoltLimits({
      type: 'Firany',
      style: 'Tunel',
      form: makeBaseForm({
        selectedFabric: firana300,
        szerokosc: 300,
        wysokosc: 280,
        wysokoscTunelu: 8,
        obszycie: 5,
      }),
    });
    expect(boltWarning?.severity).toBe('warning');
    expect(boltWarning?.requiredCm).toBe(306);
  });

  it('calculates Zasłony · Tunel with 2x tunnel height and warns when bottom hem or tunnel height is empty or zero', () => {
    const out = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Tunel',
      form: makeBaseForm({
        szerokosc: 140,
        wysokosc: 250,
        obszycie: 5,
        wysokoscTunelu: 10,
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(out.warnings).toEqual([]);
    expect(out.formulaResults.ilosc_tkaniny).toBeCloseTo(2.8, 5);
    expect(out.formulaResults.szycie_proste).toBeCloseTo(8.6, 5);

    const missingBottom = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Tunel',
      form: makeBaseForm({
        szerokosc: 140,
        wysokosc: 250,
        obszycie: '',
        wysokoscTunelu: 10,
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(missingBottom.warnings).toHaveLength(1);
    expect(missingBottom.warnings[0]).toContain('obszycia dolnego');

    const missingTunnel = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Tunel',
      form: makeBaseForm({
        szerokosc: 140,
        wysokosc: 250,
        obszycie: 5,
        wysokoscTunelu: 0,
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(missingTunnel.warnings).toHaveLength(1);
    expect(missingTunnel.warnings[0]).toContain('wysokości tunelu');

    const missingBoth = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Tunel',
      form: makeBaseForm({
        szerokosc: 140,
        wysokosc: 250,
        obszycie: '',
        wysokoscTunelu: '',
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(missingBoth.warnings).toHaveLength(1);
    expect(missingBoth.warnings[0]).toContain('obszycia dolnego ani wysokości tunelu');
  });

  it('recalculates editable and non-editable line items properly', () => {
    const kolkaItem = {
      id: 'row_kolka',
      rowType: 'kolka' as const,
      referencja: '42758905',
      opis: 'Kółka',
      cenaJednostkowa: 24.99,
      ilosc: 12,
      jednostka: 'szt' as const,
      opakowania: 2,
      packSize: 8,
      editableQty: false,
      suma: 49.98,
    };
    const updatedKolka = recalculateLineItem(kolkaItem, 30, 99);
    // Quantity stays locked for kolka and price multiplies by pack count (2)
    expect(updatedKolka.ilosc).toBe(12);
    expect(updatedKolka.suma).toBe(60);

    const fabricItem = {
      id: 'row_tkanina',
      rowType: 'tkanina' as const,
      referencja: '45190810',
      opis: 'Tkanina',
      cenaJednostkowa: 40,
      ilosc: 2.5,
      jednostka: 'mb' as const,
      editableQty: true,
      suma: 100,
    };
    const updatedFabric = recalculateLineItem(fabricItem, 50, 3);
    expect(updatedFabric.ilosc).toBe(3);
    expect(updatedFabric.suma).toBe(150);
  });

  it('formats Polish currency and plural forms correctly', () => {
    expect(formatPln(123.4)).toBe('123,40 zł');
    expect(odmianaSztuka(1)).toBe('sztuka');
    expect(odmianaSztuka(2)).toBe('sztuki');
    expect(odmianaSztuka(4)).toBe('sztuki');
    expect(odmianaSztuka(5)).toBe('sztuk');
    expect(odmianaSztuka(12)).toBe('sztuk');
    expect(odmianaSztuka(22)).toBe('sztuki');
  });

  it('rounds eyelet counts to even integers and bills packs consistently (e.g. 140 cm -> 8 rings = 1 pack)', () => {
    expect(roundToEvenRings(0)).toBe(0);
    expect(roundToEvenRings(1.2)).toBe(2);
    expect(roundToEvenRings(8.4)).toBe(8);
    expect(roundToEvenRings(9.0)).toBe(10);
    expect(roundToEvenRings(10.8)).toBe(10);
    expect(roundToEvenRings(12.0)).toBe(12);

    const out140 = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Kółka',
      form: makeBaseForm({ szerokosc: 140, wysokosc: 250 }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    const kolka140 = out140.items.find((i) => i.rowType === 'kolka')!;
    const wbijanie140 = out140.items.find((i) => i.rowType === 'wbijanie_kolek')!;
    expect(kolka140.ilosc).toBe(8);
    expect(kolka140.opakowania).toBe(1);
    expect(kolka140.suma).toBe(24.99);
    expect(wbijanie140.ilosc).toBe(8);
    expect(out140.formulaResults.ilosc_kolek).toBe(8);

    const out150 = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Kółka',
      form: makeBaseForm({ szerokosc: 150, wysokosc: 250 }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    const kolka150 = out150.items.find((i) => i.rowType === 'kolka')!;
    expect(kolka150.ilosc).toBe(10);
    expect(kolka150.opakowania).toBe(2);
  });

  it('keeps the exact same height and fabric quantity for Kółka whether measured from rod or top', () => {
    const fromTop = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Kółka',
      form: makeBaseForm({ szerokosc: 140, wysokosc: 250, obszycie: 5, pomiarKolka: 'gora' }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    const fromRod = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Kółka',
      form: makeBaseForm({ szerokosc: 140, wysokosc: 250, obszycie: 5, pomiarKolka: 'drazek' }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });

    const fabricTop = fromTop.items.find((i) => i.rowType === 'tkanina')!;
    const fabricRod = fromRod.items.find((i) => i.rowType === 'tkanina')!;
    // Both compute (250 + 15 + 10) / 100 = 2.75 mb
    expect(fabricRod.ilosc).toBeCloseTo(2.75, 2);
    expect(fabricRod.ilosc).toBeCloseTo(fabricTop.ilosc, 2);
    expect(EYELET_ROD_OFFSET_CM).toBe(0);
  });

  it('estimates gathered width range (1:1.5 – 1:2) for flat-entered Zasłony na kółkach', () => {
    expect(getEyeletGatheredRangeCm(140)).toEqual({ minCm: 70, maxCm: 93 });
    expect(getEyeletGatheredRangeCm(150)).toEqual({ minCm: 75, maxCm: 100 });
    expect(getEyeletGatheredRangeCm(0)).toEqual({ minCm: 0, maxCm: 0 });
  });

  it('detects fabric bolt width and height limit warnings accurately', () => {
    const fabric138 = STORE_PRODUCTS.find((p) => p.id === 'prod_fabric_1')!;
    const firana300 = STORE_PRODUCTS.find((p) => p.id === 'prod_firana_1')!;

    expect(extractBoltSizeCm(fabric138)).toBe(138);
    expect(
      extractBoltSizeCm({ ...fabric138, rozmiar: '', opis: 'FIR/MB 150CM TIUL BIAŁY' })
    ).toBe(150);

    // Zasłona within 138 cm bolt -> no warning
    expect(
      checkFabricBoltLimits({
        type: 'Zasłony',
        style: 'Kółka',
        form: makeBaseForm({ selectedFabric: fabric138, szerokosc: 138, wysokosc: 250 }),
      })
    ).toBeNull();

    // Zasłona wider than 138 cm bolt -> error warning suggesting 2 widths
    const wideWarn = checkFabricBoltLimits({
      type: 'Zasłony',
      style: 'Kółka',
      form: makeBaseForm({ selectedFabric: fabric138, szerokosc: 220, wysokosc: 250 }),
    });
    expect(wideWarn?.severity).toBe('error');
    expect(wideWarn?.suggestedWidths).toBe(2);

    // Firana taller than 300 cm bolt -> error warning
    const tallWarn = checkFabricBoltLimits({
      type: 'Firany',
      style: 'Kółka',
      form: makeBaseForm({
        selectedFabric: firana300,
        szerokosc: 200,
        wysokosc: 305,
        pomiarKolka: 'drazek',
      }),
    });
    expect(tallWarn?.severity).toBe('error');

    // Firana at 295 cm + 10 cm tape = 305 cm > 300 cm bolt -> warning about top allowance
    const allowanceWarn = checkFabricBoltLimits({
      type: 'Firany',
      style: 'Kółka',
      form: makeBaseForm({
        selectedFabric: firana300,
        szerokosc: 200,
        wysokosc: 295,
        pomiarKolka: 'drazek',
      }),
    });
    expect(allowanceWarn?.severity).toBe('warning');
  });

  it('prices ready-made shortening by width tiers (<=150, <=200, <=300, >300) and bills only shortening + threads when od dołu', () => {
    expect(resolveShorteningTier(140, STORE_PRODUCTS)).toMatchObject({
      tierKey: 'skracanie150',
      referencja: '49321132',
      cena: 25,
      exceedsMaxTier: false,
    });
    expect(resolveShorteningTier(200, STORE_PRODUCTS)).toMatchObject({
      tierKey: 'skrac200',
      referencja: '49994047',
      cena: 30,
      exceedsMaxTier: false,
    });
    expect(resolveShorteningTier(280, STORE_PRODUCTS)).toMatchObject({
      tierKey: 'skrac300',
      referencja: '49321181',
      cena: 35,
      exceedsMaxTier: false,
    });
    expect(resolveShorteningTier(360, STORE_PRODUCTS).exceedsMaxTier).toBe(true);

    // Works seamlessly with both new readable names and legacy DB names (even with custom refs/prices)
    expect(normalizeShorteningServiceName('skracanie150')).toBe('Skracanie do 150 cm');
    expect(normalizeShorteningServiceName('skrac200')).toBe('Skracanie do 200 cm');
    expect(normalizeShorteningServiceName('skrac300')).toBe('Skracanie do 300 cm');
    expect(normalizeShorteningServiceName('skracanie do 300cm')).toBe('Skracanie do 300 cm');
    expect(normalizeShorteningServiceName('SZYCIE PROSTE')).toBe('SZYCIE PROSTE');

    const customNamedServices: StoreProduct[] = [
      { id: 'c1', storeId: 's1', category: 'opcjeceny', referencja: '111', nazwa: 'skracanie do 150cm', cena: 27, updatedBy: 'u' },
      { id: 'c2', storeId: 's1', category: 'opcjeceny', referencja: '222', nazwa: 'Skracanie do 200 cm', cena: 33, updatedBy: 'u' },
      { id: 'c3', storeId: 's1', category: 'opcjeceny', referencja: '333', nazwa: 'skrac300', cena: 41, updatedBy: 'u' },
    ];
    expect(resolveShorteningTier(140, customNamedServices)).toMatchObject({ referencja: '111', cena: 27 });
    expect(resolveShorteningTier(180, customNamedServices)).toMatchObject({ referencja: '222', cena: 33 });
    expect(resolveShorteningTier(260, customNamedServices)).toMatchObject({ referencja: '333', cena: 41 });

    // Bottom shortening: even if style='Kółka' and fabric/accessories exist in form, ONLY shortening + threads are billed
    const outBottom = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Kółka',
      form: makeBaseForm({
        tryb: 'skracanie',
        kierunekSkracania: 'dol',
        szerokosc: 140,
        wysokosc: 235,
        iloscZamowienia: 2,
        selectedNici: [
          {
            id: 'prod_nici_1',
            referencja: '49000111',
            opis: 'NICI ARENA BRĄZOWE',
            kolor: 'Brązowy',
            cena: 6.99,
            qty: 1,
          },
        ],
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });

    expect(outBottom.warnings).toEqual([]);
    expect(outBottom.items.map((i) => i.rowType)).toEqual(['skracanie', 'nici']);
    expect(outBottom.items[0]).toMatchObject({
      referencja: '49321132',
      opis: 'Skracanie do 150 cm',
      cenaJednostkowa: 25,
      ilosc: 2,
      jednostka: 'szt',
      suma: 50,
    });
    expect(outBottom.totalAmount).toBe(56.99);

    // Bolt check is bypassed in shortening mode
    expect(
      checkFabricBoltLimits({
        type: 'Zasłony',
        style: 'Żabki',
        form: makeBaseForm({ tryb: 'skracanie', szerokosc: 280, wysokosc: 240 }),
      })
    ).toBeNull();

    // Restoring saved shortening line item preserves skracanie rowType and szt unit
    const restored = restoreSavedLineItem(
      {
        referencja: '49321132',
        opis: 'Skracanie do 150 cm',
        cena: 25,
        ilosc: '2 szt',
        suma: 50,
      },
      0,
      'loaded',
      true
    );
    expect(restored.rowType).toBe('skracanie');
    expect(restored.jednostka).toBe('szt');
    expect(restored.ilosc).toBe(2);
  });

  it('prices ready-made shortening from top (od góry) with chosen hanging style without fabric or szycie proste', () => {
    const outTopKolka = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Kółka',
      form: makeBaseForm({
        tryb: 'skracanie',
        kierunekSkracania: 'gora',
        szerokosc: 140,
        wysokosc: 240,
        iloscZamowienia: 1,
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });

    const rowTypesKolka = outTopKolka.items.map((i) => i.rowType);
    expect(rowTypesKolka).not.toContain('tkanina');
    expect(rowTypesKolka).not.toContain('szycie');
    expect(rowTypesKolka).toContain('skracanie');
    expect(rowTypesKolka).toContain('wszycie_tasmy');
    expect(rowTypesKolka).toContain('tasma');
    expect(rowTypesKolka).toContain('kolka');
    expect(rowTypesKolka).toContain('wbijanie_kolek');
    expect(outTopKolka.items[0]).toMatchObject({
      rowType: 'skracanie',
      referencja: '49321132',
      cenaJednostkowa: 25,
      ilosc: 1,
      suma: 25,
    });
    expect(outTopKolka.items.find((i) => i.rowType === 'kolka')?.ilosc).toBe(8);

    const outTopTasma = calculateSewingQuote({
      type: 'Firany',
      style: 'Taśma',
      form: makeBaseForm({
        tryb: 'skracanie',
        kierunekSkracania: 'gora',
        szerokosc: 260,
        wysokosc: 240,
        iloscZamowienia: 1,
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    const rowTypesTasma = outTopTasma.items.map((i) => i.rowType);
    expect(rowTypesTasma).toEqual(['skracanie', 'wszycie_tasmy', 'tasma']);
    expect(outTopTasma.items[0]).toMatchObject({
      referencja: '49321181',
      cenaJednostkowa: 35,
      suma: 35,
    });

    // Width > 300 cm emits a helpful warning and uses the 300 cm tier
    const outWide = calculateSewingQuote({
      type: 'Firany',
      style: 'Żabki',
      form: makeBaseForm({
        tryb: 'skracanie',
        kierunekSkracania: 'dol',
        szerokosc: 360,
        wysokosc: 240,
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(outWide.items.map((i) => i.rowType)).toEqual(['skracanie']);
    expect(outWide.warnings.length).toBe(1);
    expect(outWide.warnings[0]).toContain('300 cm');
  });
});

describe('productSearch', () => {
  const catalog: StoreProduct[] = [
    {
      id: '1',
      storeId: 's1',
      category: 'zaslony',
      referencja: '45190810',
      ean: '5901111111111',
      opis: 'TK/MB 138CM AULON BRĄZOWY',
      cena: 41.99,
      updatedBy: 'test_admin',
    },
    {
      id: '2',
      storeId: 's1',
      category: 'zaslony',
      referencja: '11223344',
      ean: '5904519999999', // Contains 451 inside EAN, should NOT appear for short query "451"
      opis: 'TK/MB 140CM WELUR ZIELONY',
      cena: 55.0,
      updatedBy: 'test_admin',
    },
    {
      id: '3',
      storeId: 's1',
      category: 'zaslony',
      referencja: '99451000',
      ean: '5902222222222',
      opis: 'TK/MB 150CM LEN BEŻOWY',
      cena: 49.0,
      updatedBy: 'test_admin',
    },
  ];

  it('ranks reference prefix matches first and ignores hidden EAN substrings for short numeric queries', () => {
    const results = filterAndRankProducts(catalog, '451');
    expect(results.map((r) => r.referencja)).toEqual(['45190810', '99451000']);
  });

  it('matches EAN codes when typing 6 or more digits', () => {
    const results = filterAndRankProducts(catalog, '5904519');
    expect(results.map((r) => r.referencja)).toEqual(['11223344']);
  });

  it('supports multi-word text queries across fields', () => {
    const results = filterAndRankProducts(catalog, 'welur zielony');
    expect(results.map((r) => r.referencja)).toEqual(['11223344']);
  });

  it('enforces minQueryLength when configured (returns empty for < 3 chars)', () => {
    expect(filterAndRankProducts(catalog, '', { minQueryLength: MIN_SEARCH_QUERY_LENGTH })).toEqual([]);
    expect(filterAndRankProducts(catalog, '45', { minQueryLength: MIN_SEARCH_QUERY_LENGTH })).toEqual([]);
    expect(filterAndRankProducts(catalog, '  45 ', { minQueryLength: MIN_SEARCH_QUERY_LENGTH })).toEqual([]);
    expect(
      filterAndRankProducts(catalog, '451', { minQueryLength: MIN_SEARCH_QUERY_LENGTH }).map(
        (r) => r.referencja
      )
    ).toEqual(['45190810', '99451000']);
  });

  it('extracts clean ring color labels', () => {
    expect(
      getKolkaColorLabel({
        id: 'k1',
        storeId: 's1',
        category: 'kolkadozaslon',
        referencja: '1',
        opis: '8 KÓŁEK DO ZASŁON 35MM MOSIĄDZ MAT',
        kolor: 'MOSIĄDZ MAT',
        cena: 24.99,
        updatedBy: 'test_admin',
      })
    ).toBe('MOSIĄDZ MAT');

    expect(
      getKolkaColorLabel({
        id: 'k2',
        storeId: 's1',
        category: 'kolkadozaslon',
        referencja: '2',
        opis: 'KOLKA DO FIRAN/ZASLON-8SZT.KOL.ANTRACYT',
        cena: 24.99,
        updatedBy: 'test_admin',
      })
    ).toBe('ANTRACYT');
  });

  it('extracts concise stiffening tape labels for mobile dropdown', () => {
    expect(
      getTasmaKolkaShortLabel({
        id: 'tk1',
        storeId: 's1',
        category: 'tasmykolka',
        referencja: '43029126',
        opis: 'TAŚ/MB USZTYW DO MOCOWANIA KÓŁEK KLEJ 10CM',
        rozmiar: '10',
        cena: 14.19,
        updatedBy: 'test_admin',
      })
    ).toBe('Taśma z klejem 10 cm');

    expect(
      getTasmaKolkaShortLabel({
        id: 'tk2',
        storeId: 's1',
        category: 'tasmykolka',
        referencja: '45376695',
        opis: 'TAŚ/MB USZTYW DO MOCOWANIA KÓŁEK 10CM',
        rozmiar: '10',
        cena: 6.19,
        updatedBy: 'test_admin',
      })
    ).toBe('Taśma bez kleju 10 cm');
  });
});

describe('csvParser', () => {
  it('parses Polish semicolon CSV report and extracts size/gathering/ring count', () => {
    const csv = [
      'Raport sklepu 038',
      'Referencja;kod EAN;Opis;CS zł',
      '45190810;5901234567890;"E TK/MB 138CM AULON";"41,99"',
      ';5900000000000;Wiersz bez referencji;10,00',
    ].join('\n');

    const { items, skipped } = parseStoreReportCsv(csv, 'zaslony');
    expect(skipped).toBe(1);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      referencja: '45190810',
      ean: '5901234567890',
      cena: 41.99,
      rozmiar: '138',
    });

    const tapeCsv = 'Referencja,Opis,Cena\n44200200,TAŚMA MARSZCZĄCA 5cm 1:2.5,3.49';
    const tapeParsed = parseStoreReportCsv(tapeCsv, 'tasmymarszczace');
    expect(tapeParsed.items[0]).toMatchObject({
      rozmiar: '5',
      marszczenie: 2.5,
      cena: 3.49,
    });
  });

  it('throws a Polish error when header row is missing', () => {
    expect(() => parseStoreReportCsv('A;B;C\n1;2;3', 'zaslony')).toThrow('nagłówków');
  });
});

describe('storeDataCache', () => {
  beforeEach(() => {
    invalidateAllStoreCaches();
  });

  it('caches and invalidates store products and formulas independently', () => {
    expect(getCachedStoreProducts('store_038')).toBeNull();
    setCachedStoreProducts('store_038', STORE_PRODUCTS);
    setCachedStoreFormulas('store_038', GLOBAL_FORMULAS);

    expect(getCachedStoreProducts('store_038')).toHaveLength(STORE_PRODUCTS.length);
    expect(getCachedStoreFormulas('store_038')).toHaveLength(GLOBAL_FORMULAS.length);

    invalidateStoreProductsCache('store_038');
    expect(getCachedStoreProducts('store_038')).toBeNull();
    expect(getCachedStoreFormulas('store_038')).toHaveLength(GLOBAL_FORMULAS.length);

    invalidateStoreFormulasCache('store_038');
    expect(getCachedStoreFormulas('store_038')).toBeNull();
  });

  it('expires entries past their TTL', () => {
    setCachedStoreProducts('store_038', STORE_PRODUCTS, -10);
    expect(getCachedStoreProducts('store_038')).toBeNull();
  });
});

describe('Ready-Made Curtains Catalog & Shortening Integration', () => {
  it('bundles all 130 firanygotowe and 394 zaslonygotowe items with unique references and valid IDs', () => {
    const firany = SEED_READY_MADE_PRODUCTS.filter((p) => p.category === 'firanygotowe');
    const zaslony = SEED_READY_MADE_PRODUCTS.filter((p) => p.category === 'zaslonygotowe');
    expect(firany).toHaveLength(130);
    expect(zaslony).toHaveLength(394);

    const idSet = new Set(SEED_READY_MADE_PRODUCTS.map((p) => p.id));
    expect(idSet.size).toBe(SEED_READY_MADE_PRODUCTS.length);

    for (const p of SEED_READY_MADE_PRODUCTS) {
      expect(p.id).toMatch(/^[a-zA-Z0-9_-]+$/);
      expect(p.referencja.length).toBeGreaterThan(0);
      expect(p.cena).toBeGreaterThanOrEqual(0);
    }
  });

  it('extracts ready-made dimensions cleanly including triple-code and zazdrostka formats', () => {
    expect(extractReadyMadeSize('FIR/TAŚMA 300/280 POLYONE BIAŁA')).toBe('300x280');
    expect(extractReadyMadeSize('FIR/TAŚMA 238560/300/160 JOLEX BIAŁA')).toBe('300x160');
    expect(extractReadyMadeSize('FIR/TUNEL DOBLE 2X200X280 BIAŁA INSPIRE')).toBe('200x280');
    expect(extractReadyMadeSize('ZAZDROSTKA Z OTWORAMI MIRI60X15 CMBIAŁY')).toBe('60x150');

    expect(
      parseReadyMadeDimensions({
        id: 'zg_45807902',
        storeId: 'store_038',
        category: 'zaslonygotowe',
        referencja: '45807902',
        opis: 'ZAS/KÓŁ 140/260 CELIO ECRU',
        rozmiar: '140x260',
        cena: 69.88,
        updatedBy: 'seed',
      })
    ).toEqual({ widthCm: 140, heightCm: 260 });

    expect(
      parseReadyMadeDimensions({
        id: 'fg_73484417',
        storeId: 'store_038',
        category: 'firanygotowe',
        referencja: '73484417',
        opis: 'ZAZDROSTKA Z OTWORAMI, CAFE, 60X150BIAŁY',
        rozmiar: '60x150',
        cena: 24.99,
        updatedBy: 'seed',
      })
    ).toEqual({ widthCm: 150, heightCm: 60 });
  });

  it('parses ready-made CSV reports for firanygotowe and zaslonygotowe', () => {
    const csv = [
      'Nomenklatura,Referencja,kod EAN,Opis,CS zł',
      '012-040-010-050,17995649,3276000221685,FIR/TAŚMA 300/280 POLYONE BIAŁA,"52,99"',
      '012-040-010-055,85127750,5906363829829,FIR/TAŚMA 238560/300/160 JOLEX BIAŁA,"97,49"',
    ].join('\n');
    const parsed = parseStoreReportCsv(csv, 'firanygotowe');
    expect(parsed.items).toHaveLength(2);
    expect(parsed.items[0]).toMatchObject({
      referencja: '17995649',
      rozmiar: '300x280',
      cena: 52.99,
    });
    expect(parsed.items[1]).toMatchObject({
      referencja: '85127750',
      rozmiar: '300x160',
      cena: 97.49,
    });
  });

  it('includes selected ready-made curtain in shortening quote and warns if target height exceeds original', () => {
    const readyMade: StoreProduct = {
      id: 'zg_45807902',
      storeId: 'store_038',
      category: 'zaslonygotowe',
      referencja: '45807902',
      opis: 'ZAS/KÓŁ 140/260 CELIO ECRU',
      rozmiar: '140x260',
      cena: 69.88,
      updatedBy: 'seed',
    };

    const quote = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Żabki',
      form: {
        ...makeBaseForm(),
        tryb: 'skracanie',
        kierunekSkracania: 'dol',
        szerokosc: 140,
        wysokosc: 240,
        iloscZamowienia: 2,
        selectedReadyMade: readyMade,
      },
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });

    expect(quote.items.map((i) => i.rowType)).toEqual(['gotowiec', 'skracanie']);
    expect(quote.items[0]).toMatchObject({
      referencja: '45807902',
      cenaJednostkowa: 69.88,
      ilosc: 2,
      jednostka: 'szt',
      suma: 139.76,
    });
    expect(quote.items[1]).toMatchObject({
      referencja: '49321132',
      ilosc: 2,
      suma: 50,
    });
    expect(quote.totalAmount).toBe(189.76);
    expect(quote.warnings).toHaveLength(0);

    const tooTall = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Żabki',
      form: {
        ...makeBaseForm(),
        tryb: 'skracanie',
        kierunekSkracania: 'dol',
        szerokosc: 140,
        wysokosc: 280,
        iloscZamowienia: 1,
        selectedReadyMade: readyMade,
      },
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    expect(tooTall.warnings.some((w) => w.includes('260 cm'))).toBe(true);
  });
});

describe('Client Cart serialization & restoration', () => {
  it('computes grand total, Polish pluralization, Firestore-safe serialization, and round-trip restore', () => {
    expect(odmianaProjekt(1)).toBe('projekt');
    expect(odmianaProjekt(2)).toBe('projekty');
    expect(odmianaProjekt(5)).toBe('projektów');
    expect(odmianaProjekt(12)).toBe('projektów');
    expect(odmianaProjekt(23)).toBe('projekty');

    const quote1 = calculateSewingQuote({
      type: 'Zasłony',
      style: 'Kółka',
      form: makeBaseForm({ szerokosc: 140, wysokosc: 250 }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });
    const quote2 = calculateSewingQuote({
      type: 'Firany',
      style: 'Taśma',
      form: makeBaseForm({
        tryb: 'skracanie',
        kierunekSkracania: 'dol',
        szerokosc: 200,
        wysokosc: 230,
      }),
      products: STORE_PRODUCTS,
      globalFormulas: GLOBAL_FORMULAS,
      storeFormulas: [],
    });

    const cartItems: CartProjectItem[] = [
      {
        id: 'c1',
        label: 'Salon — Zasłony Kółka',
        kind: 'szycie',
        type: 'Zasłony',
        style: 'Kółka',
        dimensionsSummary: '140 × 250 cm · 1 szt.',
        quantity: 1,
        seamstressNotes: 'Obszycie podwójne',
        lineItems: quote1.items,
        totalAmount: quote1.totalAmount,
        previewImageDataUrl: 'data:image/png;base64,FAKE_PREVIEW_DATA',
        addedAt: 1000,
      },
      {
        id: 'c2',
        label: 'Sypialnia — Skracanie',
        kind: 'skracanie',
        type: 'Firany',
        style: 'Taśma',
        shorteningSide: 'dol',
        dimensionsSummary: '200 × 230 cm · od dołu',
        quantity: 1,
        lineItems: quote2.items,
        totalAmount: quote2.totalAmount,
        addedAt: 2000,
      },
    ];

    const expectedTotal = Number((quote1.totalAmount + quote2.totalAmount).toFixed(2));
    expect(getCartGrandTotal(cartItems)).toBe(expectedTotal);

    const serialized = serializeCartForFirestore(cartItems);
    expect(serialized.totalAmount).toBe(expectedTotal);
    expect(serialized.type).toBe('Zasłony');
    expect(serialized.style).toBe('Kółka');
    expect(Object.keys(serialized.formData).length).toBeLessThanOrEqual(40);
    expect(serialized.lineItems.length).toBeLessThanOrEqual(30);
    // Ensure heavy base64 images are never serialized to Firestore
    expect(JSON.stringify(serialized.formData)).not.toContain('FAKE_PREVIEW_DATA');

    const savedRecord: SavedProjectRecord = {
      id: 'order_123456',
      storeId: 'store_038',
      storeName: 'Sklep 038 MIKOŁÓW',
      orderNumber: '123456',
      status: 'active',
      type: serialized.type,
      style: serialized.style,
      totalAmount: serialized.totalAmount,
      lineItems: serialized.lineItems,
      formData: serialized.formData,
      createdBy: 'test_user',
      createdAt: Date.now(),
    };

    expect(isSavedCartProject(savedRecord)).toBe(true);
    const restored = restoreCartFromSavedProject(savedRecord);
    expect(restored).toHaveLength(2);
    expect(restored[0].label).toBe('Salon — Zasłony Kółka');
    expect(restored[0].kind).toBe('szycie');
    expect(restored[0].totalAmount).toBe(quote1.totalAmount);
    expect(restored[1].label).toBe('Sypialnia — Skracanie');
    expect(restored[1].kind).toBe('skracanie');
    expect(restored[1].shorteningSide).toBe('dol');
  });

  it('caps flattened Firestore lineItems at 30 with an accurate overflow summary row', () => {
    const manyItems: CartProjectItem[] = Array.from({ length: 10 }, (_, idx) => ({
      id: `c_${idx}`,
      label: `Pokój ${idx + 1}`,
      kind: 'szycie',
      type: 'Zasłony',
      style: 'Taśma',
      dimensionsSummary: '140 × 250 cm',
      quantity: 1,
      lineItems: Array.from({ length: 4 }, (__, rIdx) => ({
        id: `r_${idx}_${rIdx}`,
        rowType: 'szycie' as const,
        referencja: `REF${idx}${rIdx}`,
        opis: `Pozycja ${rIdx}`,
        cenaJednostkowa: 10,
        ilosc: 1,
        jednostka: 'szt' as const,
        editableQty: true,
        suma: 10,
      })),
      totalAmount: 40,
      addedAt: idx,
    }));

    const serialized = serializeCartForFirestore(manyItems);
    expect(serialized.lineItems).toHaveLength(30);
    expect(serialized.lineItems[29].opis).toContain('Pozostałe pozycje z koszyka (11 poz.)');
    expect(serialized.lineItems[29].suma).toBe(110);
    const sumOfFlattened = Number(
      serialized.lineItems.reduce((acc, r) => acc + r.suma, 0).toFixed(2)
    );
    expect(sumOfFlattened).toBe(400);
    expect(serialized.totalAmount).toBe(400);
  });
});

describe('Poszewka na suwak quote engine', () => {
  it('resolves Poszewka na suwak service from store opcjeceny with ref 49321335 and 30 PLN default', () => {
    const resolved = resolvePillowcaseService(STORE_PRODUCTS);
    expect(resolved).toMatchObject({
      referencja: '49321335',
      nazwa: 'Poszewka na suwak',
      cena: 30,
    });

    // Respects custom store price override
    const customProducts: StoreProduct[] = [
      {
        id: 'opt_poszewka_suwak',
        storeId: 'store_038',
        category: 'opcjeceny',
        referencja: '49321335',
        nazwa: 'Poszewka na suwak',
        cena: 35,
        updatedBy: 'store_user',
      },
    ];
    expect(resolvePillowcaseService(customProducts).cena).toBe(35);

    // Falls back gracefully even if store opcjeceny list is empty
    expect(resolvePillowcaseService([])).toMatchObject({
      referencja: '49321335',
      cena: 30,
    });
  });

  it('calculates optimal fabric meters with +2 cm seam allowance per edge and checks bolt width', () => {
    const fabric138 = STORE_PRODUCTS.find((p) => p.id === 'prod_fabric_1')!;
    const firana300 = STORE_PRODUCTS.find((p) => p.id === 'prod_firana_1')!;

    // 40x40 -> cut 44x44 cm -> 3 panels fit across 138 cm bolt -> 2 panels (1 pc) need 1 row = 44 cm -> 0.50 mb
    const layout40 = calculatePillowcaseFabricLayout({
      widthCm: 40,
      heightCm: 40,
      quantity: 1,
      fabric: fabric138,
    });
    expect(layout40.boltWidthCm).toBe(138);
    expect(layout40.panelsPerRow).toBe(3);
    expect(layout40.rowsNeeded).toBe(1);
    expect(layout40.billedMeters).toBe(0.5);
    expect(layout40.exceedsBolt).toBe(false);

    // 2 pieces of 50x50 -> cut 54x54 -> 2 panels per row across 138 cm -> 4 panels need 2 rows = 108 cm -> 1.10 mb
    const layout50x2 = calculatePillowcaseFabricLayout({
      widthCm: 50,
      heightCm: 50,
      quantity: 2,
      fabric: fabric138,
    });
    expect(layout50x2.panelsPerRow).toBe(2);
    expect(layout50x2.rowsNeeded).toBe(2);
    expect(layout50x2.billedMeters).toBe(1.1);

    // 70x80 on 300 cm wide bolt -> rotated or normal fits 3-4 panels in 1 row (<= 0.9 mb)
    const layoutWide = calculatePillowcaseFabricLayout({
      widthCm: 70,
      heightCm: 80,
      quantity: 1,
      fabric: firana300,
    });
    expect(layoutWide.rowsNeeded).toBe(1);
    expect(layoutWide.billedMeters).toBe(0.8);

    // Oversized 150x150 on 138 cm bolt emits exceedsBolt warning
    const layoutOversized = calculatePillowcaseFabricLayout({
      widthCm: 150,
      heightCm: 150,
      quantity: 1,
      fabric: fabric138,
    });
    expect(layoutOversized.exceedsBolt).toBe(true);
  });

  it('produces complete quote with fabric, 30 PLN service per piece, optional threads, and cart round-trip', () => {
    const fabric138 = STORE_PRODUCTS.find((p) => p.id === 'prod_fabric_1')!;
    const out = calculatePillowcaseQuote({
      widthCm: 50,
      heightCm: 50,
      quantity: 2,
      zipperSide: 'dol',
      fabric: fabric138,
      selectedNici: [
        {
          id: 'prod_nici_1',
          referencja: '49000111',
          opis: 'NICI ARENA BRĄZOWE',
          cena: 6.99,
          qty: 1,
        },
      ],
      products: STORE_PRODUCTS,
    });

    expect(out.warnings).toEqual([]);
    expect(out.items.map((i) => i.rowType)).toEqual(['tkanina', 'szycie', 'nici']);
    expect(out.items[0]).toMatchObject({
      referencja: '45190810',
      ilosc: 1.1,
      jednostka: 'mb',
      suma: 46.19,
    });
    expect(out.items[1]).toMatchObject({
      referencja: '49321335',
      cenaJednostkowa: 30,
      ilosc: 2,
      jednostka: 'szt',
      suma: 60,
    });
    expect(out.items[2]).toMatchObject({
      referencja: '49000111',
      suma: 6.99,
    });
    expect(out.totalAmount).toBe(113.18);

    // Round-trip through client cart serialization
    const cartItem: CartProjectItem = {
      id: 'c_pillow',
      label: 'Poszewka na suwak (50×50 cm)',
      kind: 'poszewka',
      type: 'Zasłony',
      style: 'Żabki',
      dimensionsSummary: 'Rozmiar gotowy: 50 × 50 cm · Suwak: na dole · Ilość: 2 sztuki',
      quantity: 2,
      lineItems: out.items,
      totalAmount: out.totalAmount,
      addedAt: 1000,
    };
    const serialized = serializeCartForFirestore([cartItem]);
    const restored = restoreCartFromSavedProject({
      id: 'p_cart',
      storeId: 'store_038',
      orderNumber: '654321',
      storeName: '038 MIKOŁÓW',
      status: 'active',
      type: serialized.type,
      style: serialized.style,
      totalAmount: serialized.totalAmount,
      lineItems: serialized.lineItems,
      formData: serialized.formData,
      createdBy: 'kiosk',
    });
    expect(restored[0].kind).toBe('poszewka');
    expect(restored[0].totalAmount).toBe(113.18);
  });
});



