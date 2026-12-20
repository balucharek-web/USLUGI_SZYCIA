import type {
  CalculatorFormState,
  CurtainStyle,
  CurtainType,
  StoreProduct,
} from '../types/domain';

/**
 * Eyelet measurement origin (`drazek` vs `gora`) is informational only for the seamstress
 * and visualization; it does not add extra centimeters to the calculated fabric height.
 */
export const EYELET_ROD_OFFSET_CM = 0;

export type KolkaHeightOrigin = 'drazek' | 'gora';

export interface FabricBoltWarning {
  severity: 'error' | 'warning';
  title: string;
  message: string;
  boltSizeCm: number;
  requiredCm: number;
  suggestedWidths?: number;
}

export interface ShorteningTierInfo {
  tierKey: 'skracanie150' | 'skrac200' | 'skrac300';
  nazwa: string;
  rangeLabel: string;
  referencja: string;
  cena: number;
  maxWidthCm: number;
  exceedsMaxTier: boolean;
}

const SHORTENING_NAME_ALIASES: Record<'skracanie150' | 'skrac200' | 'skrac300', {
  canonicalName: string;
  docId: string;
  normalizedAliases: string[];
}> = {
  skracanie150: {
    canonicalName: 'Skracanie do 150 cm',
    docId: 'opt_skracanie150',
    normalizedAliases: ['skracanie150', 'skracaniedo150cm', 'skracaniedo150', 'skrac150'],
  },
  skrac200: {
    canonicalName: 'Skracanie do 200 cm',
    docId: 'opt_skrac200',
    normalizedAliases: ['skrac200', 'skracanie200', 'skracaniedo200cm', 'skracaniedo200'],
  },
  skrac300: {
    canonicalName: 'Skracanie do 300 cm',
    docId: 'opt_skrac300',
    normalizedAliases: ['skrac300', 'skracanie300', 'skracaniedo300cm', 'skracaniedo300'],
  },
};

function compactServiceKey(value: string | undefined): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '');
}

/**
 * Maps legacy shortening service names (`skracanie150`, `skrac200`, `skrac300`)
 * to clean Polish labels (`Skracanie do 150 cm`, `Skracanie do 200 cm`, `Skracanie do 300 cm`).
 * Leaves all other service names untouched.
 */
export function normalizeShorteningServiceName(rawName: string | undefined): string {
  const trimmed = String(rawName ?? '').trim();
  if (!trimmed) return trimmed;
  const compact = compactServiceKey(trimmed);
  for (const cfg of Object.values(SHORTENING_NAME_ALIASES)) {
    if (cfg.normalizedAliases.includes(compact)) {
      return cfg.canonicalName;
    }
  }
  return trimmed;
}

function findShorteningOption(
  products: StoreProduct[],
  tierKey: 'skracanie150' | 'skrac200' | 'skrac300',
  fallbackRef: string
): StoreProduct | undefined {
  const cfg = SHORTENING_NAME_ALIASES[tierKey];
  return products.find((p) => {
    if (p.category !== 'opcjeceny') return false;
    const compactName = compactServiceKey(p.nazwa);
    const compactOpis = compactServiceKey(p.opis);
    return (
      p.id === cfg.docId ||
      cfg.normalizedAliases.includes(compactName) ||
      cfg.normalizedAliases.includes(compactOpis) ||
      p.referencja?.trim() === fallbackRef
    );
  });
}

/**
 * Resolves the store's ready-made curtain shortening service tier (opcjeceny)
 * based on the ready-made panel width in cm:
 * - <= 150 cm -> Skracanie do 150 cm / skracanie150 (ref 49321132, default 25 zł)
 * - 151..200 cm -> Skracanie do 200 cm / skrac200 (ref 49994047, default 30 zł)
 * - > 200 cm -> Skracanie do 300 cm / skrac300 (ref 49321181, default 35 zł; flags exceedsMaxTier when > 300 cm)
 */
export function resolveShorteningTier(
  szerokoscCm: number,
  products: StoreProduct[]
): ShorteningTierInfo {
  const width = Number.isFinite(szerokoscCm) && szerokoscCm > 0 ? szerokoscCm : 0;

  if (width <= 150) {
    const opt = findShorteningOption(products, 'skracanie150', '49321132');
    return {
      tierKey: 'skracanie150',
      nazwa: normalizeShorteningServiceName(opt?.nazwa) || SHORTENING_NAME_ALIASES.skracanie150.canonicalName,
      rangeLabel: 'do 150 cm',
      referencja: opt?.referencja || '49321132',
      cena: Number(opt?.cena) > 0 ? Number(opt?.cena) : 25.0,
      maxWidthCm: 150,
      exceedsMaxTier: false,
    };
  }

  if (width <= 200) {
    const opt = findShorteningOption(products, 'skrac200', '49994047');
    return {
      tierKey: 'skrac200',
      nazwa: normalizeShorteningServiceName(opt?.nazwa) || SHORTENING_NAME_ALIASES.skrac200.canonicalName,
      rangeLabel: '151–200 cm',
      referencja: opt?.referencja || '49994047',
      cena: Number(opt?.cena) > 0 ? Number(opt?.cena) : 30.0,
      maxWidthCm: 200,
      exceedsMaxTier: false,
    };
  }

  const opt = findShorteningOption(products, 'skrac300', '49321181');
  return {
    tierKey: 'skrac300',
    nazwa: normalizeShorteningServiceName(opt?.nazwa) || SHORTENING_NAME_ALIASES.skrac300.canonicalName,
    rangeLabel: width > 300 ? 'pow. 300 cm (próg 300 cm)' : '201–300 cm',
    referencja: opt?.referencja || '49321181',
    cena: Number(opt?.cena) > 0 ? Number(opt?.cena) : 35.0,
    maxWidthCm: 300,
    exceedsMaxTier: width > 300,
  };
}

export interface ReadyMadeDimensions {
  widthCm: number | null;
  heightCm: number | null;
}

/**
 * Extracts width and height (in cm) from a ready-made curtain's `rozmiar` (e.g. "140x280")
 * or `opis` (e.g. "FIR/TAŚMA 300/280", "ZAZDROSTKA 60X150").
 * For zazdrostki (height 45–60 cm × width 140–150 cm), swaps axes so widthCm=140/150 and heightCm=45/60.
 */
export function parseReadyMadeDimensions(
  product: StoreProduct | null | undefined
): ReadyMadeDimensions {
  if (!product) return { widthCm: null, heightCm: null };

  const sourceText = `${product.rozmiar || ''} ${product.opis || ''}`.trim().toUpperCase();
  const isZazdrostka = /ZAZDRO/i.test(product.opis || '');

  const tryExtract = (text: string): [number, number] | null => {
    const s = text.trim().toUpperCase();
    if (!s) return null;
    const mTriple = s.match(/\d{4,}\/(\d{2,3})\/(\d{2,3})(?!\d)/);
    if (mTriple) return [parseInt(mTriple[1], 10), parseInt(mTriple[2], 10)];
    const mPair = s.match(/(?:^|[^0-9])(?:2\s*[X*]\s*)?(\d{2,3})\s*(?:CM)?\s*[X*/]\s*(\d{2,3})(?!\d)/);
    if (mPair) {
      const a = parseInt(mPair[1], 10);
      let b = parseInt(mPair[2], 10);
      if (a === 60 && b === 15 && isZazdrostka) b = 150;
      return [a, b];
    }
    return null;
  };

  const pair = tryExtract(product.rozmiar || '') ?? tryExtract(sourceText);
  if (!pair) return { widthCm: null, heightCm: null };

  const [first, second] = pair;
  if (isZazdrostka && first <= 80 && second >= 100) {
    return { widthCm: second, heightCm: first };
  }
  return { widthCm: first, heightCm: second };
}

/**
 * Rounds calculated eyelet count to the nearest even integer (minimum 2 when > 0).
 * Curtain eyelets must always be an even number so both vertical edges turn
 * symmetrically toward the wall and pack counts stay economical (e.g. 140 cm -> 8 rings = 1 pack).
 */
export function roundToEvenRings(rawCount: number): number {
  if (!Number.isFinite(rawCount) || rawCount <= 0) return 0;
  return Math.max(2, Math.round(rawCount / 2) * 2);
}

/**
 * Returns the exact finished fabric height (in cm).
 * Measurement origin (`drazek` vs `gora`) is marked visually without altering formula height.
 */
export function getEffectiveEyeletHeightCm(
  _style: CurtainStyle | null,
  wysokosc: number,
  _pomiarKolka?: KolkaHeightOrigin
): number {
  void _style;
  void _pomiarKolka;
  if (!Number.isFinite(wysokosc) || wysokosc <= 0) return 0;
  return wysokosc;
}

/**
 * Estimates the finished gathered width range (in cm) on the rod for eyelet curtains
 * entered flat (`na płasko`), covering typical gathering ratios 1:2 (fuller) to 1:1.5 (softer).
 */
export function getEyeletGatheredRangeCm(flatWidthCm: number): {
  minCm: number;
  maxCm: number;
} {
  const clean = Number(flatWidthCm) || 0;
  if (!Number.isFinite(clean) || clean <= 0) return { minCm: 0, maxCm: 0 };
  return {
    minCm: Math.round(clean / 2),
    maxCm: Math.round(clean / 1.5),
  };
}

/**
 * Estimates the exact finished gathered width (in cm) on the rod for tape curtains
 * entered flat (`na płasko`), using the selected gathering tape's ratio (e.g. 1:2).
 */
export function getTapeGatheredWidthCm(flatWidthCm: number, tapeRatio: number): number {
  const clean = Number(flatWidthCm) || 0;
  const ratio = Number(tapeRatio) || 2;
  if (!Number.isFinite(clean) || clean <= 0 || !Number.isFinite(ratio) || ratio <= 0) return 0;
  return Math.round(clean / ratio);
}

/**
 * Returns true when the configured curtain uses flat-width input, gathered-width hint,
 * and dual A4/PDF/cart sheets (DLA KRAWCOWEJ flat + DLA KLIENTA gathered).
 */
export function isDualPrintCurtainConfig(
  type: CurtainType | null | undefined,
  style: CurtainStyle | null | undefined,
  tryb?: string
): boolean {
  if (tryb === 'skracanie') return false;
  if (type === 'Zasłony') {
    return (
      style === 'Kółka' ||
      style === 'Żabki' ||
      style === 'Szelki' ||
      style === 'Taśma' ||
      style === 'Tunel'
    );
  }
  if (type === 'Firany') {
    return style === 'Kółka' || style === 'Żabki' || style === 'Szelki';
  }
  return false;
}

/**
 * Returns true when the bottom hem field (`obszycie`) applies to the current configuration.
 * For Firany · Kółka, Żabki & Szelki, `0 cm` represents a factory lead-weighted bottom (ołowianka).
 */
export function usesBottomHemField(
  type: CurtainType | null | undefined,
  style: CurtainStyle | null | undefined,
  tryb?: string
): boolean {
  if (tryb === 'skracanie') return false;
  return (
    type === 'Zasłony' ||
    (type === 'Firany' && (style === 'Kółka' || style === 'Żabki' || style === 'Szelki'))
  );
}

/**
 * Extracts fabric bolt width/height in cm from `product.rozmiar` or falls back to `opis` (e.g. "138CM", "300 CM").
 */
export function extractBoltSizeCm(product: StoreProduct | null | undefined): number | null {
  if (!product) return null;

  if (product.rozmiar) {
    const cleaned = String(product.rozmiar).replace(',', '.').trim();
    const match = cleaned.match(/(\d+(?:\.\d+)?)/);
    if (match) {
      const parsed = parseFloat(match[1]);
      if (Number.isFinite(parsed) && parsed >= 50 && parsed <= 600) {
        return parsed;
      }
    }
  }

  if (product.opis) {
    const match = product.opis.match(/\b(\d{3})\s*cm\b/i);
    if (match) {
      const parsed = parseFloat(match[1]);
      if (Number.isFinite(parsed) && parsed >= 50 && parsed <= 600) {
        return parsed;
      }
    }
  }

  return null;
}

/**
 * Checks whether the configured dimensions exceed the selected fabric bolt width (Zasłony)
 * or bolt height (Firany), including standard top/hem allowances.
 */
export function checkFabricBoltLimits(params: {
  type: CurtainType | null;
  style: CurtainStyle | null;
  form: CalculatorFormState;
}): FabricBoltWarning | null {
  const { type, style, form } = params;
  if (form.tryb === 'skracanie') return null;
  const fabric = form.selectedFabric;
  if (!type || !fabric) return null;

  const boltSizeCm = extractBoltSizeCm(fabric);
  if (!boltSizeCm) return null;

  const szerokosc = Number(form.szerokosc) || 0;
  const wysokosc = Number(form.wysokosc) || 0;

  // Zasłony: bolt dimension is fabric WIDTH (typically 138–150 cm, sometimes 280–300 cm)
  if (type === 'Zasłony') {
    if (szerokosc <= 0) return null;

    if (szerokosc > boltSizeCm) {
      const widthsNeeded = Math.ceil(szerokosc / boltSizeCm);
      return {
        severity: 'error',
        title: `Przekroczono szerokość belki tkaniny (${boltSizeCm} cm)`,
        message: `Podana szerokość (${szerokosc} cm) przekracza belkę ${boltSizeCm} cm. Wymagane łączenie ${widthsNeeded} brytów (szew pionowy) oraz zwiększenie metrażu tkaniny w kosztorysie lub wybór szerszej tkaniny.`,
        boltSizeCm,
        requiredCm: szerokosc,
        suggestedWidths: widthsNeeded,
      };
    }
    return null;
  }

  // Firany: bolt dimension is fabric HEIGHT (typically 150, 250, 280, 300, 320 cm)
  if (type === 'Firany') {
    if (wysokosc <= 0) return null;

    const effectiveHeight = getEffectiveEyeletHeightCm(style, wysokosc, form.pomiarKolka);
    const wysokoscSzelki = Number(form.wysokoscSzelki) || 0;
    const finishedPanelHeight =
      style === 'Szelki' && form.zawieszenie === 'gora'
        ? Math.max(0, effectiveHeight - wysokoscSzelki)
        : effectiveHeight;

    if (finishedPanelHeight > boltSizeCm) {
      return {
        severity: 'error',
        title: `Przekroczono wysokość belki firany (${boltSizeCm} cm)`,
        message: `Gotowa wysokość firany (${finishedPanelHeight} cm) jest większa niż wysokość wybranej belki (${boltSizeCm} cm). Wybierz firanę o wyższej belce (np. 280–300 cm) lub skoryguj wysokość.`,
        boltSizeCm,
        requiredCm: finishedPanelHeight,
      };
    }

    // Check top finishing allowance (folding/tape/tunnel) against bolt height
    let topAllowance = 0;
    if (style === 'Kółka') {
      topAllowance =
        parseFloat(String(form.selectedTasmaKolka?.rozmiar ?? '10').replace(',', '.')) || 10;
    } else if (style === 'Taśma') {
      const tapeSize =
        parseFloat(String(form.selectedTasmaMarszczaca?.rozmiar ?? '5').replace(',', '.')) || 5;
      const kryzaCm =
        form.zawieszenie === 'dol'
          ? parseFloat(String(form.kryza ?? '').replace(',', '.')) || 0
          : 0;
      topAllowance = tapeSize + kryzaCm;
    } else if (style === 'Żabki') {
      topAllowance = (Number(form.obszycieGora) || 0) * 2;
    } else if (style === 'Tunel') {
      topAllowance = (Number(form.wysokoscTunelu) || 0) * 2;
    }

    const bottomHemAllowance =
      (style === 'Kółka' || style === 'Żabki' || style === 'Szelki') &&
      (Number(form.obszycie) || 0) > 0
        ? (Number(form.obszycie) || 0) * 2
        : 0;
    const totalAllowance = Math.round((topAllowance + bottomHemAllowance) * 10) / 10;
    const totalWithAllowance = Math.round((finishedPanelHeight + totalAllowance) * 10) / 10;
    if (totalAllowance > 0 && totalWithAllowance > boltSizeCm) {
      const allowanceDesc =
        bottomHemAllowance > 0
          ? `zapasem górnym (~${topAllowance} cm) i obszyciem dolnym (~${bottomHemAllowance} cm)`
          : `zapasem górnym (~${topAllowance} cm)`;
      return {
        severity: 'warning',
        title: `Zbyt mały zapas belki firany (${boltSizeCm} cm)`,
        message: `Wysokość firany (${finishedPanelHeight} cm) wraz z ${allowanceDesc} (razem ok. ${totalWithAllowance} cm) przekracza wysokość belki (${boltSizeCm} cm). Sprawdź, czy wystarczy materiału na podwinięcie.`,
        boltSizeCm,
        requiredCm: totalWithAllowance,
      };
    }
  }

  return null;
}
