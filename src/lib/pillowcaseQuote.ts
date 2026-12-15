import { DEFAULT_PILLOWCASE_SERVICE_SEED } from '../data/seedData';
import type { QuoteLineItem, SelectedThreadItem, StoreProduct } from '../types/domain';
import { roundCurrency } from './quoteEngine';
import { extractBoltSizeCm } from './tailorChecks';

export type ZipperSide = 'dol' | 'bok';

export interface PillowcaseSizePreset {
  id: string;
  label: string;
  widthCm: number;
  heightCm: number;
}

export const PILLOWCASE_SIZE_PRESETS: PillowcaseSizePreset[] = [
  { id: '40x40', label: '40 × 40 cm', widthCm: 40, heightCm: 40 },
  { id: '45x45', label: '45 × 45 cm', widthCm: 45, heightCm: 45 },
  { id: '50x50', label: '50 × 50 cm', widthCm: 50, heightCm: 50 },
  { id: '40x60', label: '40 × 60 cm', widthCm: 40, heightCm: 60 },
  { id: '50x70', label: '50 × 70 cm', widthCm: 50, heightCm: 70 },
  { id: '70x80', label: '70 × 80 cm', widthCm: 70, heightCm: 80 },
];

/** Seam allowance per edge (2 cm on every side = +4 cm to width and +4 cm to height per panel) */
export const PILLOWCASE_SEAM_ALLOWANCE_PER_EDGE_CM = 2;
export const PILLOWCASE_DEFAULT_BOLT_CM = 140;

export interface ResolvedPillowcaseService {
  referencja: string;
  nazwa: string;
  cena: number;
}

export function resolvePillowcaseService(products: StoreProduct[]): ResolvedPillowcaseService {
  const serviceProducts = products.filter((p) => p.category === 'opcjeceny');

  const exactByIdOrRef = serviceProducts.find(
    (p) =>
      p.id === DEFAULT_PILLOWCASE_SERVICE_SEED.id ||
      p.referencja.trim() === DEFAULT_PILLOWCASE_SERVICE_SEED.referencja
  );
  if (exactByIdOrRef) {
    return {
      referencja: exactByIdOrRef.referencja || DEFAULT_PILLOWCASE_SERVICE_SEED.referencja,
      nazwa: exactByIdOrRef.nazwa || exactByIdOrRef.opis || DEFAULT_PILLOWCASE_SERVICE_SEED.nazwa || 'Poszewka na suwak',
      cena: Number.isFinite(exactByIdOrRef.cena) ? exactByIdOrRef.cena : DEFAULT_PILLOWCASE_SERVICE_SEED.cena,
    };
  }

  const byName = serviceProducts.find((p) => {
    const label = `${p.nazwa || ''} ${p.opis || ''}`.toLowerCase();
    return label.includes('poszewk') || label.includes('suwak');
  });
  if (byName) {
    return {
      referencja: byName.referencja || DEFAULT_PILLOWCASE_SERVICE_SEED.referencja,
      nazwa: byName.nazwa || byName.opis || DEFAULT_PILLOWCASE_SERVICE_SEED.nazwa || 'Poszewka na suwak',
      cena: Number.isFinite(byName.cena) ? byName.cena : DEFAULT_PILLOWCASE_SERVICE_SEED.cena,
    };
  }

  return {
    referencja: DEFAULT_PILLOWCASE_SERVICE_SEED.referencja,
    nazwa: DEFAULT_PILLOWCASE_SERVICE_SEED.nazwa || 'Poszewka na suwak',
    cena: DEFAULT_PILLOWCASE_SERVICE_SEED.cena,
  };
}

export interface PillowcaseFabricLayout {
  boltWidthCm: number;
  boltDetected: boolean;
  cutWidthCm: number;
  cutHeightCm: number;
  totalPanels: number;
  panelsPerRow: number;
  rowsNeeded: number;
  rotated: boolean;
  exceedsBolt: boolean;
  rawMeters: number;
  billedMeters: number;
}

export function calculatePillowcaseFabricLayout(params: {
  widthCm: number;
  heightCm: number;
  quantity: number;
  fabric: StoreProduct | null;
}): PillowcaseFabricLayout {
  const widthCm = Math.max(10, Math.round(params.widthCm));
  const heightCm = Math.max(10, Math.round(params.heightCm));
  const qty = Math.max(1, Math.round(params.quantity));

  const detectedBolt = extractBoltSizeCm(params.fabric);
  const boltWidthCm = detectedBolt ?? PILLOWCASE_DEFAULT_BOLT_CM;
  const boltDetected = detectedBolt !== null;

  const seamTotal = PILLOWCASE_SEAM_ALLOWANCE_PER_EDGE_CM * 2; // 4 cm
  const cutWidthCm = widthCm + seamTotal;
  const cutHeightCm = heightCm + seamTotal;
  const totalPanels = qty * 2; // front + back

  const perRowNormal = Math.floor(boltWidthCm / cutWidthCm);
  const perRowRotated = Math.floor(boltWidthCm / cutHeightCm);

  if (perRowNormal >= 1 || perRowRotated >= 1) {
    const rowsNormal = perRowNormal >= 1 ? Math.ceil(totalPanels / perRowNormal) : Infinity;
    const rawNormal = Number.isFinite(rowsNormal) ? (rowsNormal * cutHeightCm) / 100 : Infinity;

    const rowsRotated = perRowRotated >= 1 ? Math.ceil(totalPanels / perRowRotated) : Infinity;
    const rawRotated = Number.isFinite(rowsRotated) ? (rowsRotated * cutWidthCm) / 100 : Infinity;

    const useRotated = rawRotated < rawNormal - 1e-6;
    const panelsPerRow = useRotated ? perRowRotated : perRowNormal;
    const rowsNeeded = useRotated ? rowsRotated : rowsNormal;
    const rawMeters = Number((useRotated ? rawRotated : rawNormal).toFixed(3));
    const billedMeters = Math.max(0.1, Math.ceil(rawMeters * 10 - 1e-9) / 10);

    return {
      boltWidthCm,
      boltDetected,
      cutWidthCm,
      cutHeightCm,
      totalPanels,
      panelsPerRow,
      rowsNeeded,
      rotated: useRotated,
      exceedsBolt: false,
      rawMeters,
      billedMeters: Number(billedMeters.toFixed(2)),
    };
  }

  // Both sides exceed bolt width — warn and estimate conservatively
  const widthsPerPanel = Math.ceil(cutWidthCm / boltWidthCm);
  const rowsNeeded = totalPanels * widthsPerPanel;
  const rawMeters = Number(((rowsNeeded * cutHeightCm) / 100).toFixed(3));
  const billedMeters = Math.max(0.1, Math.ceil(rawMeters * 10 - 1e-9) / 10);

  return {
    boltWidthCm,
    boltDetected,
    cutWidthCm,
    cutHeightCm,
    totalPanels,
    panelsPerRow: 1,
    rowsNeeded,
    rotated: false,
    exceedsBolt: true,
    rawMeters,
    billedMeters: Number(billedMeters.toFixed(2)),
  };
}

export interface PillowcaseQuoteOutput {
  items: QuoteLineItem[];
  totalAmount: number;
  layout: PillowcaseFabricLayout;
  service: ResolvedPillowcaseService;
  warnings: string[];
}

export function calculatePillowcaseQuote(params: {
  widthCm: number;
  heightCm: number;
  quantity: number;
  zipperSide: ZipperSide;
  fabric: StoreProduct | null;
  selectedNici: SelectedThreadItem[];
  products: StoreProduct[];
}): PillowcaseQuoteOutput {
  const qty = Math.max(1, Math.round(params.quantity || 1));
  const widthCm = Math.max(10, Number(params.widthCm) || 40);
  const heightCm = Math.max(10, Number(params.heightCm) || 40);

  const layout = calculatePillowcaseFabricLayout({
    widthCm,
    heightCm,
    quantity: qty,
    fabric: params.fabric,
  });
  const service = resolvePillowcaseService(params.products);
  const warnings: string[] = [];

  if (layout.exceedsBolt) {
    warnings.push(
      `Wymiar z zapasem na szwy (${layout.cutWidthCm} × ${layout.cutHeightCm} cm) przekracza szerokość belki tkaniny (${layout.boltWidthCm} cm). Wymagane łączenie brytów lub szersza tkanina.`
    );
  }

  const items: QuoteLineItem[] = [];

  // 1. Fabric row
  const fabricPrice = params.fabric ? params.fabric.cena : 0;
  items.push({
    id: 'row_poszewka_tkanina',
    rowType: 'tkanina',
    referencja: params.fabric?.referencja || '—',
    opis: params.fabric?.opis || 'Tkanina na poszewkę (wybierz z katalogu)',
    cenaJednostkowa: fabricPrice,
    ilosc: layout.billedMeters,
    jednostka: 'mb',
    editableQty: true,
    suma: roundCurrency(fabricPrice * layout.billedMeters),
  });

  // 2. Sewing service row (per 1 piece from store opcjeceny)
  items.push({
    id: 'row_poszewka_usluga',
    rowType: 'szycie',
    referencja: service.referencja,
    opis: `${service.nazwa} (${Math.round(widthCm)}×${Math.round(heightCm)} cm)`,
    cenaJednostkowa: service.cena,
    ilosc: qty,
    jednostka: 'szt',
    editableQty: true,
    suma: roundCurrency(service.cena * qty),
  });

  // 3. Optional threads
  params.selectedNici.forEach((thread, idx) => {
    const tQty = Math.max(1, Math.round(thread.qty || 1));
    items.push({
      id: `row_poszewka_nici_${idx}_${thread.referencja}`,
      rowType: 'nici',
      referencja: thread.referencja || '—',
      opis: thread.opis,
      cenaJednostkowa: thread.cena,
      ilosc: tQty,
      jednostka: 'szt',
      editableQty: true,
      suma: roundCurrency(thread.cena * tQty),
    });
  });

  const totalAmount = roundCurrency(items.reduce((acc, item) => acc + item.suma, 0));

  return {
    items,
    totalAmount,
    layout,
    service,
    warnings,
  };
}
