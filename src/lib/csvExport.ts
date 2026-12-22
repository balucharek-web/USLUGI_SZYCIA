import { CATEGORY_META, type ProductCategory, type StoreProduct } from '../types/domain';

function escapeCsvCell(raw: unknown): string {
  const str = String(raw ?? '');
  // Neutralize spreadsheet formula injection when opening in Excel/Calc
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[;"\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function formatPricePl(val: number): string {
  if (!Number.isFinite(val)) return '0,00';
  return val.toFixed(2).replace('.', ',');
}

export function buildCatalogCsvContent(
  products: StoreProduct[],
  category?: ProductCategory
): string {
  const filtered = category
    ? products.filter((p) => p.category === category)
    : products;

  const sorted = [...filtered].sort((a, b) => {
    const catCmp = a.category.localeCompare(b.category, 'pl');
    if (catCmp !== 0) return catCmp;
    return (a.referencja || '').localeCompare(b.referencja || '', 'pl', { numeric: true });
  });

  const headers = [
    'Kategoria',
    'Referencja',
    'EAN',
    'Nazwa',
    'Opis',
    'Cena',
    'Rozmiar',
    'Ilosc',
    'Kolor',
    'Marszczenie',
  ];

  const rows = sorted.map((p) =>
    [
      CATEGORY_META[p.category]?.label ?? p.category,
      p.referencja || '',
      p.ean || '',
      p.nazwa || '',
      p.opis || '',
      formatPricePl(Number(p.cena) || 0),
      p.rozmiar || '',
      p.ilosc !== undefined ? String(p.ilosc) : '',
      p.kolor || '',
      p.marszczenie !== undefined ? String(p.marszczenie).replace('.', ',') : '',
    ]
      .map(escapeCsvCell)
      .join(';')
  );

  // Prefix UTF-8 BOM so Microsoft Excel reads Polish diacritics properly
  return `\uFEFF${headers.map(escapeCsvCell).join(';')}\r\n${rows.join('\r\n')}`;
}

export function downloadCatalogCsv(
  products: StoreProduct[],
  storeNumer: string,
  category?: ProductCategory
): number {
  const filtered = category ? products.filter((p) => p.category === category) : products;
  const csv = buildCatalogCsvContent(products, category);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const dateStamp = new Date().toISOString().slice(0, 10);
  const scopeSlug = category ?? 'caly-katalog';
  const safeStore = storeNumer.replace(/[^a-zA-Z0-9_-]/g, '') || 'sklep';

  const link = document.createElement('a');
  link.href = url;
  link.download = `katalog_${safeStore}_${scopeSlug}_${dateStamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return filtered.length;
}
