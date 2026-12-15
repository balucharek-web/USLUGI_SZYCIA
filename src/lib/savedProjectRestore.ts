import {
  BLUEPRINT_LIMITS,
  type QuoteLineItem,
  type SavedProjectRecord,
} from '../types/domain';

type SavedLineItem = SavedProjectRecord['lineItems'][number];

/**
 * Generates a Firestore-safe project ID prefixed with an inverted epoch timestamp
 * so ascending __name__ queries always return the newest projects first without
 * requiring a composite index.
 */
export function makeChronologicalProjectId(orderNumber: string, nowMs = Date.now()): string {
  const MAX_TS = 9_999_999_999_999;
  const clampedNow = Math.max(0, Math.min(MAX_TS, Math.floor(nowMs)));
  const revTs = String(MAX_TS - clampedNow).padStart(13, '0');
  const cleanOrder = orderNumber.replace(/[^0-9]/g, '').slice(0, 6) || '000000';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `p_${revTs}_${cleanOrder}_${rand}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);
}

/**
 * Restores a serialized `SavedLineItem` from Firestore back into a full `QuoteLineItem`,
 * accurately preserving ring packs (`"16 szt (2 opak.)"`) and decimal quantities with
 * either dots or commas so editing prices or exporting PDF never miscalculates totals.
 */
export function restoreSavedLineItem(
  li: SavedLineItem,
  idx: number,
  idPrefix: string,
  allowQtyEdit: boolean
): QuoteLineItem {
  const rawQty = String(li.ilosc ?? '').trim();
  const normalizedQty = rawQty.replace(',', '.');
  const kolkaPackMatch = normalizedQty.match(
    /^(\d+(?:\.\d+)?)\s*szt\.?\s*\(\s*(\d+)\s*opak\.?\s*\)/i
  );

  if (kolkaPackMatch) {
    const ilosc = parseFloat(kolkaPackMatch[1]) || 0;
    const opakowania = parseInt(kolkaPackMatch[2], 10) || 1;
    return {
      id: `${idPrefix}_${idx}`,
      rowType: 'kolka',
      referencja: li.referencja,
      opis: li.opis,
      cenaJednostkowa: li.cena,
      ilosc,
      jednostka: 'szt',
      opakowania,
      editableQty: false,
      suma: li.suma,
    };
  }

  const parsedQty = parseFloat(normalizedQty);
  const ilosc = Number.isFinite(parsedQty) && parsedQty >= 0 ? parsedQty : 1;
  const unitMatch = rawQty.match(/^\d+(?:[.,]\d+)?\s*([^\s(]+)/i);
  const rawUnit = (unitMatch?.[1] || '').toLowerCase();
  const isSzt = /\bszt/i.test(rawQty);
  const jednostka =
    rawUnit === 'usł' || rawUnit === 'usl'
      ? 'usł'
      : rawUnit === 'kpl'
        ? 'kpl'
        : rawUnit === 'godz'
          ? 'godz'
          : isSzt
            ? 'szt'
            : 'mb';
  const lowerOpis = (li.opis || '').toLowerCase();

  let rowType: QuoteLineItem['rowType'] = 'szycie';
  if (lowerOpis.includes('skracan')) {
    rowType = 'skracanie';
  } else if (idx === 0) {
    rowType = isSzt ? 'gotowiec' : 'tkanina';
  } else if (lowerOpis.includes('nić') || lowerOpis.includes('nici')) {
    rowType = 'nici';
  } else if (lowerOpis.includes('taśm') || lowerOpis.includes('tasm')) {
    rowType = 'tasma';
  }

  return {
    id: `${idPrefix}_${idx}`,
    rowType,
    referencja: li.referencja,
    opis: li.opis,
    cenaJednostkowa: li.cena,
    ilosc,
    jednostka,
    editableQty: allowQtyEdit,
    suma: li.suma,
  };
}
