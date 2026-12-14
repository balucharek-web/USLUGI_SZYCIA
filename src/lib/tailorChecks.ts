import type {
  CalculatorFormState,
  CurtainStyle,
  CurtainType,
  StoreProduct,
} from '../types/domain';

/**
 * Standard vertical fabric margin above the top edge of the curtain rod
 * when hanging on metal eyelets (kółka) with standard 10 cm stiffening tape.
 */
export const EYELET_ROD_OFFSET_CM = 3;

export type KolkaHeightOrigin = 'drazek' | 'gora';

export interface FabricBoltWarning {
  severity: 'error' | 'warning';
  title: string;
  message: string;
  boltSizeCm: number;
  requiredCm: number;
  suggestedWidths?: number;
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
 * Returns the total finished fabric height (in cm) accounting for rod-based eyelet measurement.
 */
export function getEffectiveEyeletHeightCm(
  style: CurtainStyle | null,
  wysokosc: number,
  pomiarKolka?: KolkaHeightOrigin
): number {
  if (!Number.isFinite(wysokosc) || wysokosc <= 0) return 0;
  if (style === 'Kółka' && pomiarKolka === 'drazek') {
    return wysokosc + EYELET_ROD_OFFSET_CM;
  }
  return wysokosc;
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

    const totalWithAllowance = Math.round((finishedPanelHeight + topAllowance) * 10) / 10;
    if (topAllowance > 0 && totalWithAllowance > boltSizeCm) {
      return {
        severity: 'warning',
        title: `Zbyt mały zapas belki firany (${boltSizeCm} cm)`,
        message: `Wysokość firany (${finishedPanelHeight} cm) wraz z zapasem górnym (~${topAllowance} cm, razem ok. ${totalWithAllowance} cm) przekracza wysokość belki (${boltSizeCm} cm). Sprawdź, czy wystarczy materiału na podwinięcie góry.`,
        boltSizeCm,
        requiredCm: totalWithAllowance,
      };
    }
  }

  return null;
}
