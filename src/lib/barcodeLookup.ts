import type { StoreProduct } from '../types/domain';

export interface BarcodeLookupResult {
  product: StoreProduct;
  matchedBy: 'ean' | 'referencja';
}

/** Strips whitespace, control chars, and common barcode formatting separators */
export function normalizeBarcodeValue(raw: string): string {
  return raw.replace(/[\s\r\n\t-]+/g, '').trim();
}

function stripLeadingZeros(code: string): string {
  const stripped = code.replace(/^0+/, '');
  return stripped || code;
}

/**
 * Matches a scanned EAN / barcode or reference number against the active store's product list.
 * Handles exact EAN, exact referencja, leading-zero variations (UPC-A 12-digit vs EAN-13 13-digit),
 * and store reference codes with/without leading zeros.
 */
export function findProductByBarcode(
  products: StoreProduct[],
  rawCode: string
): BarcodeLookupResult | null {
  const cleaned = normalizeBarcodeValue(rawCode);
  if (!cleaned) return null;

  const lower = cleaned.toLowerCase();
  const digitsOnly = cleaned.replace(/\D/g, '');
  const trimmedZeros = digitsOnly ? stripLeadingZeros(digitsOnly) : stripLeadingZeros(lower);

  // 1. Exact EAN match
  for (const p of products) {
    const ean = normalizeBarcodeValue(p.ean || '').toLowerCase();
    if (ean && ean === lower) {
      return { product: p, matchedBy: 'ean' };
    }
  }

  // 2. Exact Referencja match
  for (const p of products) {
    const ref = normalizeBarcodeValue(p.referencja || '').toLowerCase();
    if (ref && ref === lower) {
      return { product: p, matchedBy: 'referencja' };
    }
  }

  // 3. Leading-zero normalized EAN match (e.g., 12-digit UPC-A vs 13-digit EAN-13)
  if (digitsOnly.length >= 6) {
    for (const p of products) {
      const eanDigits = normalizeBarcodeValue(p.ean || '').replace(/\D/g, '');
      if (eanDigits && stripLeadingZeros(eanDigits) === trimmedZeros) {
        return { product: p, matchedBy: 'ean' };
      }
    }
  }

  // 4. Leading-zero normalized Referencja match (e.g. 00451234 vs 451234)
  if (trimmedZeros.length >= 4) {
    for (const p of products) {
      const refClean = normalizeBarcodeValue(p.referencja || '').toLowerCase();
      if (refClean && stripLeadingZeros(refClean) === trimmedZeros) {
        return { product: p, matchedBy: 'referencja' };
      }
    }
  }

  return null;
}

/**
 * Plays a short, crisp POS confirmation beep using Web Audio API (no external audio assets needed).
 */
export function playScanBeep(kind: 'success' | 'error' = 'success'): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = kind === 'success' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(kind === 'success' ? 1480 : 320, ctx.currentTime);
    if (kind === 'success') {
      osc.frequency.setValueAtTime(1920, ctx.currentTime + 0.055);
    }

    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.14, ctx.currentTime + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (kind === 'success' ? 0.13 : 0.22));

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (kind === 'success' ? 0.14 : 0.24));
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 300);
  } catch {
    // Ignore audio context restrictions
  }
}
