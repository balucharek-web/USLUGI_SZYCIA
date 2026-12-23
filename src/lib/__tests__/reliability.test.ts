import { describe, expect, it } from 'vitest';
import { serializeCartForFirestore } from '../cartHelpers';
import {
  getCachedStoreProducts,
  invalidateStoreProductsCache,
  setCachedStoreProducts,
} from '../storeDataCache';
import { isDynamicImportError } from '../lazyWithRetry';
import type { CartProjectItem, StoreProduct } from '../../types/domain';

function makeCartItem(id: string, extraText = ''): CartProjectItem {
  return {
    id,
    label: `Projekt ${id}`,
    kind: 'szycie',
    type: 'Zasłony',
    style: 'Żabki',
    dimensionsSummary: '200 × 250 cm',
    quantity: 1,
    totalAmount: 100,
    addedAt: Date.now(),
    lineItems: [
      {
        id: `li_${id}`,
        rowType: 'szycie',
        referencja: '12345',
        opis: `Szycie zasłony ${extraText}`,
        cenaJednostkowa: 100,
        ilosc: 1,
        jednostka: 'szt',
        editableQty: true,
        suma: 100,
      },
    ],
  };
}

describe('reliability guards', () => {
  it('serializeCartForFirestore accepts a normal cart', () => {
    const res = serializeCartForFirestore([makeCartItem('1'), makeCartItem('2')]);
    expect(res.totalAmount).toBe(200);
    expect(res.formData.projectCount).toBe(2);
  });

  it('serializeCartForFirestore rejects carts with more than 50 projects', () => {
    const tooMany = Array.from({ length: 51 }, (_, i) => makeCartItem(String(i + 1)));
    expect(() => serializeCartForFirestore(tooMany)).toThrow(/Maksymalnie można zapisać 50/i);
  });

  it('serializeCartForFirestore rejects carts exceeding the 900 KB Firestore safety cap', () => {
    const bloatedLine = {
      id: 'li_big',
      rowType: 'szycie' as const,
      referencja: '12345',
      opis: 'x'.repeat(200),
      cenaJednostkowa: 10,
      ilosc: 1,
      jednostka: 'szt',
      editableQty: true,
      suma: 10,
    };
    const hugeCart = Array.from({ length: 45 }, (_, i) => ({
      ...makeCartItem(String(i + 1)),
      lineItems: Array.from({ length: 90 }, (__, j) => ({
        ...bloatedLine,
        id: `li_${i}_${j}`,
      })),
    }));
    expect(() => serializeCartForFirestore(hugeCart)).toThrow(/limit rozmiaru bazy/i);
  });

  it('storeDataCache stores and invalidates store product entries', () => {
    const sample: StoreProduct[] = [
      {
        id: 'p1',
        storeId: 'store_test_rel',
        category: 'zaslony',
        referencja: '999',
        opis: 'Tkanina testowa',
        cena: 50,
        updatedBy: 'test',
      },
    ];
    setCachedStoreProducts('store_test_rel', sample);
    expect(getCachedStoreProducts('store_test_rel')?.length).toBe(1);
    invalidateStoreProductsCache('store_test_rel');
    expect(getCachedStoreProducts('store_test_rel')).toBeNull();
  });

  it('isDynamicImportError detects chunk fetch failures accurately', () => {
    expect(
      isDynamicImportError(
        new TypeError('Failed to fetch dynamically imported module: /src/Foo.tsx')
      )
    ).toBe(true);
    expect(isDynamicImportError(new Error('Normal validation error'))).toBe(false);
  });
});
