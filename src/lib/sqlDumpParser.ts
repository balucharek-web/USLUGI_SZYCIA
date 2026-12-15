import {
  BLUEPRINT_LIMITS,
  clampNumber,
  clampString,
  type FormulaStyle,
  type FormulaType,
  type ProductCategory,
} from '../types/domain';
import { normalizeAndMigrateFormula } from './safeMathParser';
import { normalizeShorteningServiceName } from './tailorChecks';

export interface SqlParsedStore {
  sqlId: string;
  storeId: string;
  numer: string;
  nazwa: string;
  isTestStore: boolean;
  products: SqlParsedProduct[];
  formulas: SqlParsedFormula[];
  counts: Record<ProductCategory, number> & { formulas: number };
}

export interface SqlParsedProduct {
  docId: string;
  category: ProductCategory;
  referencja: string;
  ean?: string;
  opis?: string;
  nazwa?: string;
  cena: number;
  rozmiar?: string;
  ilosc?: number;
  kolor?: string;
  marszczenie?: number;
}

export interface SqlParsedFormula {
  docId: string;
  typ: FormulaType;
  styl: FormulaStyle;
  nazwa: string;
  wzor: string;
}

export interface SqlMigrationData {
  stores: SqlParsedStore[];
  globalFormulas: SqlParsedFormula[];
  totalProducts: number;
  totalStoreFormulas: number;
}

type SqlRowMap = Record<string, string | null>;

function repairPolishText(input: string): string {
  return input
    .replace(/WBIJANIE K\?\?EK/gi, 'WBIJANIE KÓŁEK')
    .replace(/K\?\?EK/gi, 'KÓŁEK')
    .trim();
}

function makeSlug(input: string, maxLen = 40): string {
  const ascii = input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (ascii || 'item').slice(0, maxLen);
}

function normalizeSqlFormulaType(raw: string): FormulaType {
  const s = raw.trim().toLowerCase();
  return s === 'firany' ? 'firany' : 'zasłony';
}

function normalizeSqlFormulaStyle(raw: string): FormulaStyle {
  const s = raw.trim().toLowerCase();
  if (s.includes('kół') || s.includes('kol')) return 'kółka';
  if (s.includes('taśm') || s.includes('tasm')) return 'taśma';
  if (s.includes('szelk')) return 'szelki';
  if (s.includes('tunel')) return 'tunel';
  return 'zabki';
}

function extractTableRows(sql: string, tableName: string): SqlRowMap[] {
  const regex = new RegExp(
    `INSERT\\s+INTO\\s+\`${tableName}\`\\s*\\(([^)]+)\\)\\s*VALUES\\s*([\\s\\S]*?);(?=\\r?\\n|$)`,
    'gi'
  );
  const rows: SqlRowMap[] = [];

  for (const match of sql.matchAll(regex)) {
    const columns = match[1]
      .split(',')
      .map((c) => c.trim().replace(/^`|`$/g, ''));
    const body = match[2];

    let i = 0;
    const len = body.length;
    while (i < len) {
      while (i < len && body[i] !== '(') i++;
      if (i >= len) break;
      i++; // skip '('

      const values: Array<string | null> = [];
      while (i < len) {
        while (i < len && /\s/.test(body[i])) i++;
        if (i >= len) break;

        if (body[i] === "'") {
          i++;
          let val = '';
          while (i < len) {
            const ch = body[i];
            if (ch === '\\' && i + 1 < len) {
              const nxt = body[i + 1];
              if (nxt === 'n') val += '\n';
              else if (nxt === 'r') val += '\r';
              else if (nxt === 't') val += '\t';
              else val += nxt;
              i += 2;
            } else if (ch === "'" && body[i + 1] === "'") {
              val += "'";
              i += 2;
            } else if (ch === "'") {
              i++;
              break;
            } else {
              val += ch;
              i++;
            }
          }
          values.push(val);
        } else {
          let val = '';
          while (i < len && body[i] !== ',' && body[i] !== ')') {
            val += body[i++];
          }
          const trimmed = val.trim();
          values.push(trimmed.toUpperCase() === 'NULL' ? null : trimmed);
        }

        while (i < len && /\s/.test(body[i])) i++;
        if (body[i] === ',') {
          i++;
          continue;
        }
        if (body[i] === ')') {
          i++;
          break;
        }
      }

      if (values.length === columns.length) {
        const obj: SqlRowMap = {};
        for (let c = 0; c < columns.length; c++) {
          obj[columns[c]] = values[c];
        }
        rows.push(obj);
      }
    }
  }

  return rows;
}

const TABLE_TO_CATEGORY: Array<{ table: string; category: ProductCategory; prefix: string }> = [
  { table: 'zaslony', category: 'zaslony', prefix: 'zas' },
  { table: 'firany', category: 'firany', prefix: 'fir' },
  { table: 'tasmymarszczce', category: 'tasmymarszczace', prefix: 'tm' },
  { table: 'kolkadozaslon', category: 'kolkadozaslon', prefix: 'kol' },
  { table: 'tasmykolka', category: 'tasmykolka', prefix: 'tk' },
  { table: 'nici', category: 'nici', prefix: 'nic' },
  { table: 'opcjeceny', category: 'opcjeceny', prefix: 'opt' },
];

export function parseSewingSqlDump(sqlText: string): SqlMigrationData {
  const rawStores = extractTableRows(sqlText, 'sklepy');
  if (rawStores.length === 0) {
    throw new Error('Nie znaleziono tabeli `sklepy` w wybranym pliku SQL.');
  }

  const storeBySqlId = new Map<string, SqlParsedStore>();
  for (const row of rawStores) {
    const role = (row.role || 'store').trim().toLowerCase();
    if (role === 'admin') continue; // Skip ADM account — admin uses Google Auth

    const sqlId = String(row.id ?? '').trim();
    const numer = clampString(row.numer, BLUEPRINT_LIMITS.STORE_NUMER_MAX).replace(/[^A-Za-z0-9_-]/g, '');
    const nazwa = clampString(repairPolishText(String(row.nazwa ?? '')), BLUEPRINT_LIMITS.STORE_NAZWA_MAX);
    if (!sqlId || !numer || !nazwa) continue;

    const storeId = `store_${numer}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);
    const isTestStore = nazwa.toUpperCase() === 'TESTOWY';

    storeBySqlId.set(sqlId, {
      sqlId,
      storeId,
      numer,
      nazwa,
      isTestStore,
      products: [],
      formulas: [],
      counts: {
        zaslony: 0,
        firany: 0,
        zaslonygotowe: 0,
        firanygotowe: 0,
        tasmymarszczace: 0,
        kolkadozaslon: 0,
        tasmykolka: 0,
        nici: 0,
        opcjeceny: 0,
        formulas: 0,
      },
    });
  }

  let totalProducts = 0;

  for (const { table, category, prefix } of TABLE_TO_CATEGORY) {
    const rows = extractTableRows(sqlText, table);
    for (const row of rows) {
      const sqlStoreId = String(row.sklep_id ?? '').trim();
      const targetStore = storeBySqlId.get(sqlStoreId);
      if (!targetStore) continue; // Skip orphaned rows from deleted store IDs

      const sqlRowId = String(row.id ?? '').replace(/[^a-zA-Z0-9_-]/g, '') || makeSlug(String(row.referencja || row.nazwa || 'row'));
      const referencja = clampString(row.referencja ?? '', BLUEPRINT_LIMITS.REF_MAX);
      const cena = clampNumber(row.cena ?? 0, 0, BLUEPRINT_LIMITS.MAX_PRICE);

      const docId =
        category === 'opcjeceny'
          ? `opt_${makeSlug(repairPolishText(String(row.nazwa ?? sqlRowId)), 60)}`.slice(0, BLUEPRINT_LIMITS.ID_MAX)
          : `sql_${prefix}_${sqlRowId}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);

      const prod: SqlParsedProduct = {
        docId,
        category,
        referencja,
        cena,
      };

      if (category === 'opcjeceny') {
        prod.nazwa = clampString(
          normalizeShorteningServiceName(repairPolishText(String(row.nazwa ?? ''))),
          BLUEPRINT_LIMITS.NAZWA_MAX
        );
      } else {
        const ean = clampString(row.ean ?? '', BLUEPRINT_LIMITS.EAN_MAX);
        if (ean) prod.ean = ean;
        const opis = clampString(repairPolishText(String(row.opis ?? '')), BLUEPRINT_LIMITS.OPIS_MAX);
        if (opis) prod.opis = opis;
      }

      if (row.rozmiar !== undefined && row.rozmiar !== null && String(row.rozmiar).trim() !== '') {
        prod.rozmiar = clampString(row.rozmiar, BLUEPRINT_LIMITS.ROZMIAR_MAX);
      }
      if (category === 'kolkadozaslon') {
        prod.ilosc = clampNumber(row.ilosc ?? 8, 1, 10000);
        const kolor = clampString(repairPolishText(String(row.kolor ?? '')), BLUEPRINT_LIMITS.KOLOR_MAX);
        if (kolor) prod.kolor = kolor;
      }
      if (category === 'nici') {
        const kolor = clampString(repairPolishText(String(row.kolor ?? '')), BLUEPRINT_LIMITS.KOLOR_MAX);
        if (kolor) prod.kolor = kolor;
      }
      if (category === 'tasmymarszczace') {
        prod.marszczenie = clampNumber(row.marszczenie ?? 2, 0, 20);
      }

      targetStore.products.push(prod);
      targetStore.counts[category]++;
      totalProducts++;
    }
  }

  // Parse wzory_obliczen (sklep_id = 0 -> globalFormulas, sklep_id > 0 -> store overrides)
  const rawFormulas = extractTableRows(sqlText, 'wzory_obliczen');
  const globalFormulas: SqlParsedFormula[] = [];
  const seenGlobalKeys = new Set<string>();
  let totalStoreFormulas = 0;

  for (const row of rawFormulas) {
    const sqlStoreId = String(row.sklep_id ?? '').trim();
    const typ = normalizeSqlFormulaType(String(row.typ ?? 'zasłony'));
    const styl = normalizeSqlFormulaStyle(String(row.styl ?? 'kółka'));
    const nazwa = clampString(row.nazwa ?? '', BLUEPRINT_LIMITS.FORMULA_NAME_MAX);
    const wzor = clampString(normalizeAndMigrateFormula(String(row.wzor ?? '')), BLUEPRINT_LIMITS.FORMULA_EXPR_MAX);
    if (!nazwa || !wzor) continue;

    const keySlug = `${makeSlug(typ, 12)}_${makeSlug(styl, 12)}_${makeSlug(nazwa, 40)}`;

    if (sqlStoreId === '0') {
      if (seenGlobalKeys.has(keySlug)) continue;
      seenGlobalKeys.add(keySlug);
      globalFormulas.push({
        docId: `gf_${keySlug}`.slice(0, BLUEPRINT_LIMITS.ID_MAX),
        typ,
        styl,
        nazwa,
        wzor,
      });
    } else {
      const targetStore = storeBySqlId.get(sqlStoreId);
      if (!targetStore) continue;
      targetStore.formulas.push({
        docId: `sf_${keySlug}`.slice(0, BLUEPRINT_LIMITS.ID_MAX),
        typ,
        styl,
        nazwa,
        wzor,
      });
      targetStore.counts.formulas++;
      totalStoreFormulas++;
    }
  }

  const stores = Array.from(storeBySqlId.values()).sort((a, b) =>
    a.numer.localeCompare(b.numer, 'pl', { numeric: true })
  );

  return {
    stores,
    globalFormulas,
    totalProducts,
    totalStoreFormulas,
  };
}
