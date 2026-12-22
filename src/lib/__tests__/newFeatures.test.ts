import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  CalculationFormula,
  CartProjectItem,
  SavedProjectRecord,
  StoreProduct,
} from '../../types/domain';
import {
  CURTAIN_DIMENSION_PRESETS,
  SHORTENING_HEIGHT_PRESETS,
  getRecentFabricCategory,
  getRecentProductsForCategory,
  recordRecentProduct,
} from '../recentSelections';
import {
  buildPreviewFromCartItem,
  buildPreviewFromSavedProject,
} from '../savedProjectPreview';
import { getLegacyFormulaMigration } from '../quoteEngine';

function makeProduct(overrides: Partial<StoreProduct>): StoreProduct {
  return {
    id: overrides.id ?? overrides.referencja ?? 'p1',
    storeId: 'store_038',
    category: overrides.category ?? 'zaslony',
    referencja: overrides.referencja ?? 'REF1',
    opis: overrides.opis ?? 'Tkanina testowa',
    cena: overrides.cena ?? 49.99,
    updatedBy: 'tester',
    ...overrides,
  };
}

describe('recentSelections', () => {
  const originalWindow = globalThis.window;
  let storageData: Map<string, string>;

  beforeEach(() => {
    storageData = new Map<string, string>();
    const mockStorage = {
      getItem: (key: string) => storageData.get(key) ?? null,
      setItem: (key: string, val: string) => {
        storageData.set(key, val);
      },
      removeItem: (key: string) => {
        storageData.delete(key);
      },
      clear: () => {
        storageData.clear();
      },
      key: () => null,
      length: 0,
    } as Storage;

    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: { localStorage: mockStorage },
    });
  });

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      Object.defineProperty(globalThis, 'window', {
        configurable: true,
        value: originalWindow,
      });
    }
  });

  it('maps CurtainType to recent fabric category', () => {
    expect(getRecentFabricCategory('Firany')).toBe('firany');
    expect(getRecentFabricCategory('Zasłony')).toBe('zaslony');
    expect(getRecentFabricCategory(null)).toBeNull();
  });

  it('deduplicates, isolates categories/stores, and caps at 5 items per category', () => {
    const zaslony = Array.from({ length: 7 }, (_, i) =>
      makeProduct({ id: `z${i}`, category: 'zaslony', referencja: `Z${i}` })
    );
    const firana = makeProduct({ id: 'f1', category: 'firany', referencja: 'F1' });
    const catalog = [...zaslony, firana];

    for (const p of zaslony) {
      recordRecentProduct('store_038', p);
    }
    // Re-selecting Z2 moves it to the front without duplicating
    recordRecentProduct('store_038', zaslony[2]);
    recordRecentProduct('store_038', firana);

    const recentZaslony = getRecentProductsForCategory('store_038', 'zaslony', catalog);
    expect(recentZaslony.map((p) => p.referencja)).toEqual(['Z2', 'Z6', 'Z5', 'Z4', 'Z3']);

    const recentFirany = getRecentProductsForCategory('store_038', 'firany', catalog);
    expect(recentFirany.map((p) => p.referencja)).toEqual(['F1']);

    // Different store stays isolated
    expect(getRecentProductsForCategory('store_999', 'zaslony', catalog)).toEqual([]);
  });

  it('ignores non-fabric products', () => {
    const tape = makeProduct({ id: 't1', category: 'tasmymarszczace', referencja: 'T1' });
    recordRecentProduct('store_038', tape);
    expect(getRecentProductsForCategory('store_038', 'zaslony', [tape])).toEqual([]);
    expect(getRecentProductsForCategory('store_038', 'tasmymarszczace', [tape])).toEqual([]);
  });

  it('exports expected quick dimension presets', () => {
    expect(CURTAIN_DIMENSION_PRESETS.length).toBeGreaterThanOrEqual(4);
    expect(CURTAIN_DIMENSION_PRESETS[0]).toEqual({ label: '140×250', szerokosc: 140, wysokosc: 250 });
    expect(SHORTENING_HEIGHT_PRESETS).toEqual([220, 230, 240, 250]);
  });
});

describe('savedProjectPreview', () => {
  const catalog: StoreProduct[] = [
    makeProduct({ id: 'f_1', category: 'firany', referencja: 'FIR100', opis: 'Woal biały' }),
    makeProduct({
      id: 'tm_1',
      category: 'tasmymarszczace',
      referencja: 'TAS2',
      opis: 'Taśma 1:2',
      marszczenie: 2,
      rozmiar: '5',
    }),
  ];

  it('reconstructs curtain sewing preview from SavedProjectRecord', () => {
    const project: SavedProjectRecord = {
      id: 'proj1',
      storeId: 'store_038',
      storeName: 'Mikołów',
      orderNumber: '123456',
      type: 'Firany',
      style: 'Kółka',
      formData: {
        tryb: 'szycie',
        szerokosc: 300,
        wysokosc: 250,
        iloscZamowienia: 2,
        obszycie: 5,
        fabricRef: 'FIR100',
        pomiarKolka: 'drazek',
      },
      lineItems: [
        {
          referencja: 'FIR100',
          opis: 'Woal biały',
          cena: 20,
          ilosc: '6.20 mb',
          suma: 124,
        },
        {
          referencja: 'WB',
          opis: 'Wbijanie kółek',
          cena: 2,
          ilosc: '18 szt',
          suma: 36,
        },
      ],
      totalAmount: 160,
      createdAt: new Date().toISOString(),
      createdBy: 'u1',
      status: 'active',
    };

    const preview = buildPreviewFromSavedProject(project, catalog);
    expect(preview).not.toBeNull();
    expect(preview?.kind).toBe('curtain');
    if (preview?.kind === 'curtain') {
      expect(preview.form.szerokosc).toBe(300);
      expect(preview.form.wysokosc).toBe(250);
      expect(preview.form.obszycie).toBe(5);
      expect(preview.form.pomiarKolka).toBe('drazek');
      expect(preview.form.selectedFabric?.referencja).toBe('FIR100');
      expect(preview.ringsCount).toBe(18);
    }
  });

  it('reconstructs pillowcase preview and returns null for custom services', () => {
    const pillow: SavedProjectRecord = {
      id: 'p1',
      storeId: 'store_038',
      storeName: 'Mikołów',
      orderNumber: '123457',
      type: 'Zasłony',
      style: 'Taśma',
      formData: {
        tryb: 'poszewka',
        szerokosc: 45,
        wysokosc: 65,
        iloscZamowienia: 3,
        zipperSide: 'bok',
      },
      lineItems: [],
      totalAmount: 90,
      createdAt: new Date().toISOString(),
      createdBy: 'u1',
      status: 'active',
    };
    expect(buildPreviewFromSavedProject(pillow)).toEqual({
      kind: 'pillowcase',
      widthCm: 45,
      heightCm: 65,
      quantity: 3,
      zipperSide: 'bok',
    });

    const custom: SavedProjectRecord = {
      ...pillow,
      formData: { tryb: 'niestandardowa' },
    };
    expect(buildPreviewFromSavedProject(custom)).toBeNull();
  });

  it('parses historical CartProjectItem dimensionsSummary into curtain preview', () => {
    const cartItem: CartProjectItem = {
      id: 'c1',
      kind: 'szycie',
      label: 'Firany · Taśma',
      type: 'Firany',
      style: 'Taśma',
      quantity: 1,
      dimensionsSummary:
        'Szerokość przed marszczeniem: 400 cm · Wysokość gotowa: 245 cm · Obszycie dolne: 5 cm · Taśma 1:2 · Kryza: 3 cm · Zawieszenie: od dołu',
      lineItems: [
        {
          id: 'l_t',
          referencja: 'CUSTOM_T',
          opis: 'Taśma wave 1:2',
          cenaJednostkowa: 8,
          ilosc: 4.1,
          jednostka: 'mb',
          suma: 32.8,
          editableQty: true,
          rowType: 'tasma',
        },
      ],
      totalAmount: 100,
      addedAt: Date.now(),
    };

    const preview = buildPreviewFromCartItem(cartItem, catalog);
    expect(preview?.kind).toBe('curtain');
    if (preview?.kind === 'curtain') {
      expect(preview.form.szerokosc).toBe(400);
      expect(preview.form.wysokosc).toBe(245);
      expect(preview.form.obszycie).toBe(5);
      expect(preview.form.kryza).toBe('3');
      expect(preview.form.zawieszenie).toBe('dol');
      expect(preview.form.selectedTasmaMarszczaca?.marszczenie).toBe(2);
    }
  });

  it('parses tunnel and szelki details from CartProjectItem summary', () => {
    const tunnelItem: CartProjectItem = {
      id: 'c2',
      kind: 'szycie',
      label: 'Firany · Tunel 200×230',
      type: 'Firany',
      style: 'Tunel',
      quantity: 1,
      dimensionsSummary: 'Szerokość: 200 cm · Wysokość: 230 cm · Tunel: 10 cm · Szelki: 6×12 cm',
      lineItems: [],
      totalAmount: 80,
      addedAt: Date.now(),
    };
    const preview = buildPreviewFromCartItem(tunnelItem);
    expect(preview?.kind).toBe('curtain');
    if (preview?.kind === 'curtain') {
      expect(preview.form.wysokoscTunelu).toBe(10);
      expect(preview.form.szerokoscSzelki).toBe(6);
      expect(preview.form.wysokoscSzelki).toBe(12);
    }
  });
});

describe('getLegacyFormulaMigration', () => {
  it('returns migrated formula for legacy Firany · Taśma and Firany · Tunel', () => {
    const legacyTasma: CalculationFormula = {
      id: 'gt1',
      scope: 'global',
      typ: 'firany',
      styl: 'taśma',
      nazwa: 'szycie_proste',
      wzor: '((wysokosc + rozmiar_tasma) * 2) / cm_na_metr',
      updatedBy: 'admin',
    };
    const migratedTasma = getLegacyFormulaMigration(legacyTasma);
    expect(migratedTasma).not.toBeNull();
    expect(migratedTasma).toContain('czy_obszycie');

    const legacyTunel: CalculationFormula = {
      id: 'gt2',
      scope: 'global',
      typ: 'firany',
      styl: 'tunel',
      nazwa: 'szycie_proste',
      wzor: '(((wysokosc + (wysokosc_tunelu * 2)) * 2) + (szerokosc + 10)) / cm_na_metr',
      updatedBy: 'admin',
    };
    const migratedTunel = getLegacyFormulaMigration(legacyTunel);
    expect(migratedTunel).not.toBeNull();
    expect(migratedTunel).toContain('1 + czy_obszycie');
  });

  it('returns null for already-modern formulas', () => {
    const modern: CalculationFormula = {
      id: 'gt3',
      scope: 'global',
      typ: 'firany',
      styl: 'tunel',
      nazwa: 'szycie_proste',
      wzor: '(((wysokosc + (wysokosc_tunelu * 2) + (2 * obszycie)) * 2) + ((1 + czy_obszycie) * (szerokosc + 10))) / cm_na_metr',
      updatedBy: 'admin',
    };
    expect(getLegacyFormulaMigration(modern)).toBeNull();
  });
});
