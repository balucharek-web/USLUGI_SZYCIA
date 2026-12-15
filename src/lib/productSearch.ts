import type { StoreProduct } from '../types/domain';

/**
 * Extracts a short, clean ring color label for mobile-friendly dropdown display.
 * Prefers the dedicated `kolor` field and falls back to parsing the color out of `opis`.
 */
export function getKolkaColorLabel(k: StoreProduct): string {
  const direct = (k.kolor || '').trim();
  if (direct) return direct;
  const opis = (k.opis || '').trim();
  if (opis) {
    const kolMatch = opis.match(/KOL\.?\s*([A-Za-zĄĆĘŁŃÓŚŹŻąćęłńóśźż0-9\- ]+)$/i);
    if (kolMatch?.[1]) return kolMatch[1].trim();
    const cleaned = opis
      .replace(/^(\d+\s*)?(KÓŁEK|KOŁEK|KOLKA|KÓŁKA)\s+DO\s+(FIRAN\/)?ZAS[ŁL](ON)?\.?\s*/i, '')
      .replace(/^\d+\s*MM\s*/i, '')
      .trim();
    if (cleaned) return cleaned;
    return opis;
  }
  return k.referencja;
}

/**
 * Extracts a concise, mobile-friendly label for stiffening tape used with eyelets (tasmykolka),
 * removing redundant prefixes and prices (full reference & price appear in Kosztorys).
 */
export function getTasmaKolkaShortLabel(t: StoreProduct): string {
  const opis = (t.opis || '').trim();
  const size = (t.rozmiar || '').trim();
  if (!opis) {
    return size ? `Taśma ${size} cm (${t.referencja})` : t.referencja;
  }
  const hasGlue = /\bklej/i.test(opis);
  const cleaned = opis
    .replace(/^TA[ŚS](?:MA)?\s*\/\s*MB\s*/i, '')
    .replace(/^TA[ŚS]MA\s*/i, '')
    .replace(/\bUSZTYW(?:NIAJ[ĄA]CA)?\s*/i, '')
    .replace(/\bDO\s+(?:MOCOWANIA\s+)?K[ÓO][ŁL]EK\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  // If what remains is just the dimension (e.g. "10CM") or "KLEJ 10CM", make it natural Polish
  if (!cleaned || /^\d+(?:[.,]\d+)?\s*cm$/i.test(cleaned)) {
    const dim = size || cleaned.replace(/\s*cm$/i, '');
    return dim ? `Taśma bez kleju ${dim} cm` : 'Taśma usztywniająca';
  }
  if (/^klej(?:\s+\d+(?:[.,]\d+)?\s*cm)?$/i.test(cleaned)) {
    const dim = size || cleaned.replace(/^klej\s*/i, '').replace(/\s*cm$/i, '');
    return dim ? `Taśma z klejem ${dim} cm` : 'Taśma z klejem';
  }

  const label = cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
  if (size && !label.toLowerCase().includes(`${size.toLowerCase()}cm`) && !label.toLowerCase().includes(`${size.toLowerCase()} cm`)) {
    return `${hasGlue && !label.toLowerCase().includes('klej') ? 'Taśma z klejem · ' : ''}${label} · ${size} cm`;
  }
  return label;
}

/**
 * Relevance-ranked search across store products (fabrics, tapes, threads, catalog).
 *
 * Ranking order:
 * 0. Exact reference or exact EAN match
 * 1. Reference starts with query
 * 2. Numeric queries (>=6 digits): EAN starts with query; Text queries: description/name/color starts with query
 * 3. Reference contains query
 * 4. Numeric queries (>=6 digits): EAN contains query; Text queries: description/name/color contains query
 * 5. Numeric queries: description/name contains query; Text queries: EAN contains query
 * 6. Multi-word queries: all tokens present across product fields
 *
 * Short numeric queries (<6 digits) intentionally skip hidden EAN substrings so typing the start
 * of a reference number (e.g. "451") never surfaces unrelated items that happen to contain those
 * digits inside a 13-digit barcode.
 */
export const MIN_SEARCH_QUERY_LENGTH = 3;

export function filterAndRankProducts(
  list: StoreProduct[],
  rawQuery: string,
  options?: { limit?: number; sortByReference?: boolean; minQueryLength?: number }
): StoreProduct[] {
  const limit = options?.limit;
  const sortByReference = options?.sortByReference ?? false;
  const minQueryLength = options?.minQueryLength ?? 0;
  const q = rawQuery.trim().toLowerCase();

  if (minQueryLength > 0 && q.length < minQueryLength) {
    return [];
  }

  if (!q) {
    const base = sortByReference
      ? [...list].sort((a, b) => a.referencja.localeCompare(b.referencja, 'pl', { numeric: true }))
      : list;
    return limit ? base.slice(0, limit) : base;
  }

  const isNumericOnly = /^\d+$/.test(q);
  const tokens = q.split(/\s+/).filter(Boolean);
  const scored: Array<{ item: StoreProduct; rank: number }> = [];

  for (const p of list) {
    const ref = (p.referencja || '').toLowerCase();
    const ean = (p.ean || '').toLowerCase();
    const opis = (p.opis || '').toLowerCase();
    const nazwa = (p.nazwa || '').toLowerCase();
    const kolor = (p.kolor || '').toLowerCase();

    let rank = Infinity;

    if (ref === q || (ean && ean === q)) {
      rank = 0;
    } else if (ref.startsWith(q)) {
      rank = 1;
    } else if (isNumericOnly) {
      if (q.length >= 6 && ean.startsWith(q)) {
        rank = 2;
      } else if (ref.includes(q)) {
        rank = 3;
      } else if (q.length >= 6 && ean.includes(q)) {
        rank = 4;
      } else if (opis.includes(q) || nazwa.includes(q)) {
        rank = 5;
      }
    } else {
      if (opis.startsWith(q) || nazwa.startsWith(q) || kolor.startsWith(q)) {
        rank = 2;
      } else if (ref.includes(q)) {
        rank = 3;
      } else if (opis.includes(q) || nazwa.includes(q) || kolor.includes(q)) {
        rank = 4;
      } else if (ean && ean.includes(q)) {
        rank = 5;
      } else if (tokens.length > 1) {
        const haystack = `${ref} ${opis} ${nazwa} ${kolor} ${ean}`;
        if (tokens.every((t) => haystack.includes(t))) {
          rank = 6;
        }
      }
    }

    if (rank < Infinity) {
      scored.push({ item: p, rank });
    }
  }

  scored.sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (isNumericOnly || sortByReference) {
      return a.item.referencja.localeCompare(b.item.referencja, 'pl', { numeric: true });
    }
    return (a.item.opis || a.item.referencja).localeCompare(
      b.item.opis || b.item.referencja,
      'pl'
    );
  });

  const ranked = scored.map((entry) => entry.item);
  return limit ? ranked.slice(0, limit) : ranked;
}
