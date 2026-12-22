import { describe, expect, it, beforeEach } from 'vitest';
import { buildCatalogCsvContent } from '../csvExport';
import { evaluateStoreReadiness } from '../storeReadiness';
import {
  filterAndSortProjects,
  formatPickupDatePl,
  generateSuggestedOrderNumber,
  getProjectServiceBucket,
  isProjectOlderThanSixMonths,
  SIX_MONTHS_MS,
} from '../orderWorkflow';
import { buildCartShareText, buildSingleQuoteShareText } from '../quoteShare';
import { getAdminNoteMeta } from '../adminNotesMeta';
import {
  duplicateCartProjectItem,
  loadStoreCartFromStorage,
  saveStoreCartToStorage,
} from '../cartHelpers';
import type { CalculationFormula, CartProjectItem, SavedProjectRecord, StoreProduct } from '../../types/domain';

function makeProduct(overrides: Partial<StoreProduct> = {}): StoreProduct {
  return {
    id: overrides.id || 'p1',
    storeId: 'store_038',
    category: 'zaslony',
    referencja: 'REF1',
    opis: 'Tkanina testowa',
    cena: 49.9,
    updatedBy: 'admin',
    ...overrides,
  };
}

function makeProject(overrides: Partial<SavedProjectRecord> = {}): SavedProjectRecord {
  return {
    id: overrides.id || 'proj_1',
    storeId: 'store_038',
    orderNumber: '123456',
    type: 'Zasłony',
    style: 'Kółka',
    storeName: '038 Mikołów',
    status: 'active',
    formData: {},
    lineItems: [{ referencja: 'REF1', opis: 'Pozycja', cena: 100, ilosc: '1 szt', suma: 100 }],
    totalAmount: 100,
    createdBy: 'kiosk',
    createdAt: { toMillis: () => 1_700_000_000_000 },
    ...overrides,
  };
}

function makeCartItem(overrides: Partial<CartProjectItem> = {}): CartProjectItem {
  return {
    id: 'cart_1',
    label: 'Salon',
    kind: 'szycie',
    type: 'Zasłony',
    style: 'Kółka',
    dimensionsSummary: '200 × 250 cm',
    quantity: 1,
    lineItems: [
      {
        id: 'li_1',
        rowType: 'tkanina',
        referencja: 'T1',
        opis: 'Zasłona len',
        cenaJednostkowa: 100,
        ilosc: 2,
        jednostka: 'mb',
        editableQty: true,
        suma: 200,
      },
    ],
    totalAmount: 200,
    addedAt: 1000,
    ...overrides,
  };
}

describe('csvExport', () => {
  it('generates UTF-8 BOM semicolon CSV with Polish decimal commas and neutralizes formula injection', () => {
    const products: StoreProduct[] = [
      makeProduct({ id: '1', category: 'zaslony', referencja: '100', opis: '=SUM(A1:A2)', cena: 12.5 }),
      makeProduct({ id: '2', category: 'opcjeceny', referencja: '999', nazwa: 'Szycie; boki', cena: 25 }),
    ];

    const csvAll = buildCatalogCsvContent(products);
    expect(csvAll.startsWith('\uFEFF')).toBe(true);
    expect(csvAll).toContain("'=SUM(A1:A2)");
    expect(csvAll).toContain('"Szycie; boki"');
    expect(csvAll).toContain('12,50');
    expect(csvAll).toContain('25,00');

    const csvOnlyPrices = buildCatalogCsvContent(products, 'opcjeceny');
    expect(csvOnlyPrices).toContain('999');
    expect(csvOnlyPrices).not.toContain('=SUM(A1:A2)');
  });
});

describe('storeReadiness', () => {
  const globalFormula: CalculationFormula = {
    id: 'gf1',
    scope: 'global',
    typ: 'zasłony',
    styl: 'kółka',
    nazwa: 'Tkanina',
    wzor: 'szerokosc * 2',
    active: true,
    updatedBy: 'admin',
  };

  it('flags missing opcjeceny and core categories as critical', () => {
    const report = evaluateStoreReadiness([], [], []);
    expect(report.status).toBe('missing');
    expect(report.issues.some((i) => i.id === 'missing_opcjeceny')).toBe(true);
    expect(report.issues.some((i) => i.id === 'missing_formulas')).toBe(true);
  });

  it('reports warning for zero-price services and ready when core catalog is complete', () => {
    const fullProducts: StoreProduct[] = [
      makeProduct({ category: 'zaslony' }),
      makeProduct({ category: 'firany' }),
      makeProduct({ category: 'tasmymarszczace' }),
      makeProduct({ category: 'kolkadozaslon' }),
      makeProduct({ category: 'nici' }),
      makeProduct({ category: 'opcjeceny', cena: 0 }),
    ];
    const warnReport = evaluateStoreReadiness(fullProducts, [globalFormula], []);
    expect(warnReport.status).toBe('warning');
    expect(warnReport.zeroPriceServicesCount).toBe(1);

    const readyProducts = fullProducts.map((p) => (p.category === 'opcjeceny' ? { ...p, cena: 15 } : p));
    const readyReport = evaluateStoreReadiness(readyProducts, [globalFormula], []);
    expect(readyReport.status).toBe('ready');
    expect(readyReport.issues).toHaveLength(0);
  });
});

describe('orderWorkflow', () => {
  const now = 1_750_000_000_000;
  const recent = now - 1000 * 60 * 60 * 24 * 5;
  const veryOld = now - SIX_MONTHS_MS - 1000 * 60 * 60 * 24 * 10;

  const sample: SavedProjectRecord[] = [
    makeProject({
      id: 'p_recent_cart',
      orderNumber: '111111',
      totalAmount: 500,
      createdAt: { toMillis: () => recent },
      formData: { tryb: 'koszyk', projectCount: 2, workflowStatus: 'w_szyciu', opisKlienta: 'Salon Anna' },
    }),
    makeProject({
      id: 'p_old_active',
      orderNumber: '222222',
      totalAmount: 150,
      createdAt: { toMillis: () => veryOld },
      formData: { tryb: 'poszewka', workflowStatus: 'gotowe' },
    }),
    makeProject({
      id: 'p_archived',
      orderNumber: '333333',
      status: 'archived',
      totalAmount: 300,
      createdAt: { toMillis: () => veryOld },
      formData: { tryb: 'niestandardowa', customTitle: 'Lambrekiny' },
    }),
  ];

  it('filters by status, age, and service bucket accurately', () => {
    expect(filterAndSortProjects(sample, { search: '', filter: 'older_6m', sort: 'newest', nowMs: now }).map((p) => p.id)).toEqual(['p_old_active']);
    expect(filterAndSortProjects(sample, { search: '', filter: 'archived', sort: 'newest', nowMs: now }).map((p) => p.id)).toEqual(['p_archived']);
    expect(filterAndSortProjects(sample, { search: '', filter: 'w_szyciu', sort: 'newest', nowMs: now }).map((p) => p.id)).toEqual(['p_recent_cart']);
    expect(filterAndSortProjects(sample, { search: 'anna', filter: 'all', sort: 'newest', nowMs: now }).map((p) => p.id)).toEqual(['p_recent_cart']);
    expect(isProjectOlderThanSixMonths(sample[1], now)).toBe(true);
    expect(isProjectOlderThanSixMonths(sample[2], now)).toBe(false);
    expect(getProjectServiceBucket(sample[0])).toBe('koszyk');
    expect(getProjectServiceBucket(sample[1])).toBe('poszewka');
    expect(getProjectServiceBucket(sample[2])).toBe('niestandardowa');
  });

  it('sorts by amount descending and generates valid 6-digit order numbers', () => {
    expect(filterAndSortProjects(sample, { search: '', filter: 'all', sort: 'amount_desc', nowMs: now }).map((p) => p.id)).toEqual([
      'p_recent_cart',
      'p_archived',
      'p_old_active',
    ]);
    const generated = generateSuggestedOrderNumber(['111111', '222222']);
    expect(generated).toMatch(/^[0-9]{6}$/);
    expect(formatPickupDatePl('2026-12-30')).toBe('30.12.2026');
  });
});

describe('quoteShare & adminNotesMeta', () => {
  it('formats readable Polish share text for single and cart quotes', () => {
    const single = buildSingleQuoteShareText({
      storeNumer: '038',
      storeName: 'Mikołów',
      orderNumber: '482910',
      serviceLabel: 'Szycie · Zasłony · Kółka',
      dimensionsSummary: '200 × 250 cm',
      items: [{ opis: 'Tkanina', iloscLabel: '4 mb', suma: 199.6 }],
      totalAmount: 199.6,
      pickupDate: '2026-12-31',
      notes: 'Równy dół',
    });
    expect(single).toContain('Sklep 038 Mikołów');
    expect(single).toContain('#482910');
    expect(single).toContain('31.12.2026');
    expect(single).toContain('Równy dół');

    const cart = buildCartShareText({
      storeNumer: '038',
      storeName: 'Mikołów',
      items: [makeCartItem({ label: 'Salon', totalAmount: 250 })],
    });
    expect(cart).toContain('Salon');
    expect(cart).toContain('250,00');
  });

  it('maps adminNote keys to readable Polish labels and target service tabs', () => {
    expect(getAdminNoteMeta('szycie_zaslony_kolka')).toMatchObject({
      label: 'Szycie · Zasłony · Kółka',
      serviceTab: 'szycie_zaslon',
    });
    expect(getAdminNoteMeta('skracanie_firany_tasma')).toMatchObject({
      label: 'Skracanie · Firany · Taśma',
      serviceTab: 'skracanie_gotowca',
    });
    expect(getAdminNoteMeta('pillowcase').serviceTab).toBe('poszewka_na_suwak');
    expect(getAdminNoteMeta('custom_service').serviceTab).toBe('usluga_niestandardowa');
  });
});

describe('cartHelpers persistence & duplication', () => {
  beforeEach(() => {
    const createMemoryStorage = () => {
      const store = new Map<string, string>();
      return {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, v),
        removeItem: (k: string) => void store.delete(k),
        clear: () => void store.clear(),
        key: (i: number) => [...store.keys()][i] ?? null,
        get length() {
          return store.size;
        },
      };
    };
    Object.defineProperty(globalThis, 'window', {
      value: {
        localStorage: createMemoryStorage(),
        sessionStorage: createMemoryStorage(),
      },
      configurable: true,
    });
  });

  it('duplicates cart items cleanly with distinct ids and cloned lineItems', () => {
    const orig = makeCartItem({ id: 'a1', label: 'Salon', editDraft: { szerokosc: 200 } });
    const copy = duplicateCartProjectItem(orig);
    expect(copy.id).not.toBe(orig.id);
    expect(copy.label).toBe('Salon (kopia)');
    expect(copy.lineItems).toEqual(orig.lineItems);
    expect(copy.lineItems[0]).not.toBe(orig.lineItems[0]);
    expect(copy.editDraft).toEqual({ szerokosc: 200 });
  });

  it('persists cart to localStorage and migrates legacy sessionStorage drafts seamlessly', () => {
    const legacyItem = makeCartItem({ id: 'legacy_1', label: 'Sypialnia' });
    window.sessionStorage.setItem('szycieplus_client_cart_v1_store_038', JSON.stringify([legacyItem]));

    const loaded = loadStoreCartFromStorage('store_038');
    expect(loaded).toHaveLength(1);
    expect(loaded[0].label).toBe('Sypialnia');
    expect(window.localStorage.getItem('szycieplus_client_cart_v1_store_038')).not.toBeNull();
    expect(window.sessionStorage.getItem('szycieplus_client_cart_v1_store_038')).toBeNull();

    saveStoreCartToStorage('store_038', []);
    expect(window.localStorage.getItem('szycieplus_client_cart_v1_store_038')).toBeNull();
  });
});
