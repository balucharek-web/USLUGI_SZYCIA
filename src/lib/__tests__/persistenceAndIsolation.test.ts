import { describe, expect, it } from 'vitest';
import { deduplicateCsvProducts } from '../csvParser';
import { formatLineItemQuantity, recalculateLineItem } from '../quoteEngine';
import {
  makeChronologicalProjectId,
  restoreSavedLineItem,
} from '../savedProjectRestore';
import {
  getCachedStoreProducts,
  invalidateStoreProductsCache,
  setCachedStoreProducts,
} from '../storeDataCache';
import { BLUEPRINT_LIMITS } from '../../types/domain';
import { formatCartProjectDisplayTitle } from '../cartHelpers';

describe('restoreSavedLineItem', () => {
  it('restores ring packs accurately and recalculates price by pack count, not piece count', () => {
    const restored = restoreSavedLineItem(
      {
        referencja: '42758905',
        opis: '8 KÓŁEK DO ZASŁON 35MM MOSIĄDZ MAT',
        cena: 24.99,
        ilosc: '16 szt (2 opak.)',
        suma: 49.98,
      },
      2,
      'loaded',
      true
    );

    expect(restored.rowType).toBe('kolka');
    expect(restored.ilosc).toBe(16);
    expect(restored.opakowania).toBe(2);
    expect(restored.jednostka).toBe('szt');
    expect(restored.editableQty).toBe(false);
    expect(formatLineItemQuantity(restored)).toBe('16 szt (2 opak.)');

    // Editing unit price to 30 zł must multiply by 2 packs (= 60 zł), NOT 16 pieces (= 480 zł)
    const updated = recalculateLineItem(restored, 30, restored.ilosc);
    expect(updated.suma).toBe(60);
  });

  it('restores decimal meter quantities with both dot and comma separators', () => {
    const withComma = restoreSavedLineItem(
      {
        referencja: '45190635',
        opis: 'TK/MB 140 ZASŁONA BEŻ',
        cena: 39.99,
        ilosc: '3,25 mb',
        suma: 129.97,
      },
      0,
      'loaded',
      true
    );

    expect(withComma.rowType).toBe('tkanina');
    expect(withComma.ilosc).toBe(3.25);
    expect(withComma.jednostka).toBe('mb');
  });
});

describe('deduplicateCsvProducts', () => {
  it('removes duplicate references (case/whitespace insensitive) and keeps the latest row', () => {
    const result = deduplicateCsvProducts([
      { referencja: ' 45190635 ', ean: '111', opis: 'Stara cena', cena: 19.99 },
      { referencja: '88888888', ean: '222', opis: 'Inny produkt', cena: 25.0 },
      { referencja: '45190635', ean: '111', opis: 'Nowa cena', cena: 29.99 },
    ]);

    expect(result).toHaveLength(2);
    expect(result.find((p) => p.referencja.trim() === '45190635')?.cena).toBe(29.99);
    expect(result.find((p) => p.referencja.trim() === '88888888')?.cena).toBe(25.0);
  });
});

describe('makeChronologicalProjectId', () => {
  it('produces valid Firestore IDs where newer projects sort before older projects ascending', () => {
    const olderId = makeChronologicalProjectId('999999', 1_700_000_000_000);
    const newerId = makeChronologicalProjectId('000001', 1_700_000_060_000);

    expect(BLUEPRINT_LIMITS.ID_REGEX.test(olderId)).toBe(true);
    expect(BLUEPRINT_LIMITS.ID_REGEX.test(newerId)).toBe(true);
    expect(newerId.length).toBeLessThanOrEqual(BLUEPRINT_LIMITS.ID_MAX);
    // Ascending lexicographical comparison puts the newer ID strictly before the older ID
    expect(newerId < olderId).toBe(true);
  });
});

describe('storeDataCache isolation', () => {
  it('keeps cached products strictly isolated per storeId', () => {
    setCachedStoreProducts('store_038', [
      { id: 'opt_1', storeId: 'store_038', category: 'opcjeceny', referencja: '1', cena: 10, updatedBy: 'uid_test' },
    ]);
    setCachedStoreProducts('store_004', [
      { id: 'opt_1', storeId: 'store_004', category: 'opcjeceny', referencja: '1', cena: 14, updatedBy: 'uid_test' },
    ]);

    expect(getCachedStoreProducts('store_038')?.[0].cena).toBe(10);
    expect(getCachedStoreProducts('store_004')?.[0].cena).toBe(14);

    invalidateStoreProductsCache('store_038');
    expect(getCachedStoreProducts('store_038')).toBeNull();
    expect(getCachedStoreProducts('store_004')?.[0].cena).toBe(14);

    invalidateStoreProductsCache('store_004');
  });
});

describe('formatCartProjectDisplayTitle', () => {
  it('avoids repeating kind label when project label already contains it', () => {
    expect(
      formatCartProjectDisplayTitle({
        label: 'Poszewka na suwak (40×40 cm)',
        kind: 'poszewka',
        type: 'Zasłony',
        style: 'Żabki',
      })
    ).toBe('Poszewka na suwak (40×40 cm)');

    expect(
      formatCartProjectDisplayTitle({
        label: 'Zasłony · Kółka (140×250 cm)',
        kind: 'szycie',
        type: 'Zasłony',
        style: 'Kółka',
      })
    ).toBe('Zasłony · Kółka (140×250 cm)');
  });

  it('appends kind label cleanly when user enters a custom room name', () => {
    expect(
      formatCartProjectDisplayTitle({
        label: 'Salon okno prawe',
        kind: 'szycie',
        type: 'Firany',
        style: 'Taśma',
      })
    ).toBe('Salon okno prawe — Firany · Taśma');
  });
});
