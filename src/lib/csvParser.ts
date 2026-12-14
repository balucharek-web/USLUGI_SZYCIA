import type { ProductCategory } from '../types/domain';
import { BLUEPRINT_LIMITS, clampNumber, clampString } from '../types/domain';

export interface ParsedCsvProduct {
  referencja: string;
  ean: string;
  opis: string;
  cena: number;
  rozmiar?: string;
  ilosc?: number;
  kolor?: string;
  marszczenie?: number;
}

function normalizeHeader(h: string): string {
  return h
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function parsePrice(raw: string): number {
  const cleaned = raw
    .trim()
    .replace(/[\s\u00A0]/g, '')
    .replace(',', '.')
    .replace(/[^0-9.-]/g, '');
  if (!cleaned || cleaned === '.' || cleaned === '-') return 0;
  return clampNumber(parseFloat(cleaned), 0, BLUEPRINT_LIMITS.MAX_PRICE);
}

function extractCurtainSize(opis: string): string {
  const t = opis.trim();
  if (!t) return '0';
  const m1 = t.match(/\b(?:TK|FIR)\s*\/\s*MB\s*(\d{2,3})\b/i);
  if (m1) return String(parseInt(m1[1], 10));
  const m2 = t.match(/\b(\d{2,3})\s*cm\b/i);
  if (m2) return String(parseInt(m2[1], 10));
  const m3 = t.match(/(\d{2,3})\s*$/);
  if (m3) return String(parseInt(m3[1], 10));
  return '0';
}

export function extractReadyMadeSize(opis: string): string {
  const s = opis.trim().toUpperCase();
  if (!s) return '';
  // Manufacturer pattern code followed by /W/H (e.g. "238560/300/160")
  const mTriple = s.match(/\d{4,}\/(\d{2,3})\/(\d{2,3})(?!\d)/);
  if (mTriple) return `${parseInt(mTriple[1], 10)}x${parseInt(mTriple[2], 10)}`;
  // Standard WxH or W/H (with optional "2X" pack prefix, not preceded by another digit)
  const mPair = s.match(/(?:^|[^0-9])(?:2\s*[X*]\s*)?(\d{2,3})\s*(?:CM)?\s*[X*/]\s*(\d{2,3})(?!\d)/);
  if (mPair) {
    const a = parseInt(mPair[1], 10);
    let b = parseInt(mPair[2], 10);
    if (a === 60 && b === 15 && /ZAZDRO/i.test(s)) b = 150;
    return `${a}x${b}`;
  }
  return '';
}

function extractTapeSize(opis: string): string {
  const m = opis.match(/(\d+(?:[.,]\d+)?)\s*cm/i);
  if (m) return m[1].replace(',', '.');
  return '5';
}

function extractTapeGathering(opis: string): number {
  const m = opis.match(/1\s*:\s*(\d+(?:[.,]\d+)?)/);
  if (m) return clampNumber(parseFloat(m[1].replace(',', '.')), 0, 20);
  return 2;
}

function extractRingCount(opis: string): number {
  const m = opis.match(/\b(\d{1,2})\s*(?:SZT|K[ÓO][ŁL]EK|K[ÓO][ŁL])/i);
  if (m) return clampNumber(parseInt(m[1], 10), 1, 100);
  return 8;
}

function parseCsvRows(text: string): string[][] {
  // Auto-detect delimiter (semicolon vs comma) from header area
  const sampleLines = text.split(/\r?\n/).slice(0, 10).join('\n');
  const delimiter = (sampleLines.match(/;/g)?.length ?? 0) > (sampleLines.match(/,/g)?.length ?? 0) ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(current);
      current = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(current);
      rows.push(row);
      row = [];
      current = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(current);
      rows.push(row);
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current);
    rows.push(row);
  }
  return rows;
}

export function parseStoreReportCsv(
  text: string,
  category: ProductCategory
): { items: ParsedCsvProduct[]; skipped: number } {
  const rows = parseCsvRows(text);
  let headerIdxMap: Record<string, number> | null = null;
  const items: ParsedCsvProduct[] = [];
  let skipped = 0;

  for (const row of rows) {
    const isEmpty = row.every((c) => c.trim() === '');
    if (isEmpty) continue;

    if (!headerIdxMap) {
      const joined = row.join('|').toLowerCase();
      if (joined.includes('referencja') && joined.includes('opis')) {
        headerIdxMap = {};
        row.forEach((cell, idx) => {
          headerIdxMap![normalizeHeader(cell)] = idx;
        });
      }
      continue;
    }

    const getVal = (...candidates: string[]): string => {
      for (const c of candidates) {
        const key = normalizeHeader(c);
        const idx = headerIdxMap![key];
        if (idx !== undefined && row[idx] !== undefined) {
          return row[idx].trim();
        }
      }
      return '';
    };

    const referencja = clampString(getVal('Referencja', 'Ref'), BLUEPRINT_LIMITS.REF_MAX);
    if (!referencja) {
      skipped++;
      continue;
    }

    const ean = clampString(getVal('kod EAN', 'EAN'), BLUEPRINT_LIMITS.EAN_MAX);
    const opis = clampString(getVal('Opis', 'Nazwa'), BLUEPRINT_LIMITS.OPIS_MAX);
    const cena = parsePrice(getVal('CS zł', 'CS zl', 'Cena', 'Cena zł'));

    const item: ParsedCsvProduct = {
      referencja,
      ean,
      opis,
      cena,
    };

    if (category === 'zaslony' || category === 'firany') {
      item.rozmiar = clampString(getVal('Rozmiar') || extractCurtainSize(opis), BLUEPRINT_LIMITS.ROZMIAR_MAX);
    } else if (category === 'zaslonygotowe' || category === 'firanygotowe') {
      const parsedSize = clampString(getVal('Rozmiar') || extractReadyMadeSize(opis), BLUEPRINT_LIMITS.ROZMIAR_MAX);
      if (parsedSize) item.rozmiar = parsedSize;
    } else if (category === 'tasmymarszczace') {
      item.rozmiar = clampString(getVal('Rozmiar') || extractTapeSize(opis), BLUEPRINT_LIMITS.ROZMIAR_MAX);
      const rawMarsz = getVal('Marszczenie');
      item.marszczenie = rawMarsz ? clampNumber(rawMarsz, 0, 20) : extractTapeGathering(opis);
    } else if (category === 'kolkadozaslon') {
      const rawQty = getVal('Ilość', 'Ilosc');
      item.ilosc = rawQty ? clampNumber(rawQty, 1, 100) : extractRingCount(opis);
      item.kolor = clampString(getVal('Kolor') || opis.slice(0, 40), BLUEPRINT_LIMITS.KOLOR_MAX);
    } else if (category === 'nici') {
      item.kolor = clampString(getVal('Kolor'), BLUEPRINT_LIMITS.KOLOR_MAX);
    }

    items.push(item);
  }

  if (!headerIdxMap) {
    throw new Error('Nie znaleziono wiersza nagłówków zawierającego kolumny „Referencja” i „Opis”.');
  }

  return { items, skipped };
}

/**
 * Deduplicates parsed CSV rows by normalized `referencja` (last occurrence wins),
 * preventing duplicate product documents or double-updates in a single Firestore batch.
 */
export function deduplicateCsvProducts(items: ParsedCsvProduct[]): ParsedCsvProduct[] {
  const byRef = new Map<string, ParsedCsvProduct>();
  for (const item of items) {
    const key = item.referencja.trim().toLowerCase();
    if (!key) continue;
    byRef.set(key, item);
  }
  return Array.from(byRef.values());
}

