import type {
  CalculatorFormState,
  CartProjectItem,
  CurtainStyle,
  CurtainType,
  SavedProjectRecord,
  StoreProduct,
} from '../types/domain';
import type { ZipperSide } from './pillowcaseQuote';

export interface ReconstructedCurtainPreview {
  kind: 'curtain';
  type: CurtainType;
  style: CurtainStyle;
  form: CalculatorFormState;
  ringsCount: number;
  szelkiCount: number;
}

export interface ReconstructedPillowcasePreview {
  kind: 'pillowcase';
  widthCm: number;
  heightCm: number;
  quantity: number;
  zipperSide: ZipperSide;
}

export type ReconstructedProjectPreview =
  | ReconstructedCurtainPreview
  | ReconstructedPillowcasePreview;

function parseNumberFromRegex(text: string, regex: RegExp): number | null {
  const match = text.match(regex);
  if (!match?.[1]) return null;
  const val = parseFloat(match[1].replace(',', '.'));
  return Number.isFinite(val) ? val : null;
}

function findProductByRef(
  products: StoreProduct[],
  ref: unknown,
  category?: StoreProduct['category']
): StoreProduct | null {
  const cleanRef = String(ref ?? '').trim();
  if (!cleanRef || cleanRef === '—') return null;
  return (
    products.find(
      (p) => (!category || p.category === category) && String(p.referencja ?? '').trim() === cleanRef
    ) ?? null
  );
}

function parseRatioFromSummary(text: string): number | null {
  const match = text.match(/1\s*:\s*(\d+(?:[.,]\d+)?)/);
  if (!match?.[1]) return null;
  const ratio = parseFloat(match[1].replace(',', '.'));
  return Number.isFinite(ratio) && ratio > 0 ? ratio : null;
}

function estimateEvenCount(widthCm: number): number {
  if (!Number.isFinite(widthCm) || widthCm <= 0) return 0;
  return Math.max(2, Math.round((widthCm / 100) * 6 / 2) * 2);
}

function buildBaseForm(overrides: Partial<CalculatorFormState> = {}): CalculatorFormState {
  return {
    tryb: 'szycie',
    kierunekSkracania: 'dol',
    selectedFabric: null,
    selectedReadyMade: null,
    szerokosc: 0,
    wysokosc: 0,
    iloscZamowienia: 1,
    obszycie: 0,
    obszycieGora: 0,
    szerokoscSzelki: 5,
    wysokoscSzelki: 10,
    wysokoscTunelu: 8,
    kryza: '',
    uwagiKrawcowej: '',
    zawieszenie: 'gora',
    pomiarKolka: 'gora',
    selectedKolka: null,
    selectedTasmaKolka: null,
    selectedTasmaMarszczaca: null,
    selectedNici: [],
    ...overrides,
  };
}

/**
 * Reconstructs SVG preview parameters from a single saved Firestore project
 * without requiring raster images to be stored in Firestore.
 */
export function buildPreviewFromSavedProject(
  project: SavedProjectRecord,
  products: StoreProduct[] = []
): ReconstructedProjectPreview | null {
  const fd = project.formData ?? {};
  const tryb = String(fd.tryb ?? 'szycie');

  if (tryb === 'niestandardowa') {
    return null;
  }

  if (tryb === 'poszewka') {
    const widthCm = Number(fd.szerokosc) || 40;
    const heightCm = Number(fd.wysokosc) || 40;
    const quantity = Math.max(1, Math.round(Number(fd.iloscZamowienia) || 1));
    const rawSide = String(fd.zipperSide ?? 'dol');
    const zipperSide: ZipperSide = rawSide === 'bok' ? 'bok' : 'dol';
    return { kind: 'pillowcase', widthCm, heightCm, quantity, zipperSide };
  }

  const width = Number(fd.szerokosc) || 0;
  const height = Number(fd.wysokosc) || 0;
  if (width <= 0 || height <= 0) return null;

  const isShortening = tryb === 'skracanie';
  const kierunekSkracania = fd.kierunekSkracania === 'gora' ? 'gora' : 'dol';
  const zawieszenie = fd.zawieszenie === 'dol' ? 'dol' : 'gora';
  const pomiarKolka = fd.pomiarKolka === 'drazek' ? 'drazek' : 'gora';

  const fabricRef = fd.fabricRef ?? project.lineItems?.[0]?.referencja;
  const selectedFabric = isShortening
    ? null
    : findProductByRef(products, fabricRef, project.type === 'Firany' ? 'firany' : 'zaslony') ??
      findProductByRef(products, fabricRef);
  const selectedReadyMade = isShortening
    ? findProductByRef(products, fd.readyMadeRef ?? project.lineItems?.[0]?.referencja)
    : null;
  const selectedKolka = findProductByRef(products, fd.kolkaRef, 'kolkadozaslon');
  const selectedTasmaKolka = findProductByRef(products, fd.tasmaKolkaRef, 'tasmykolka');
  const selectedTasmaMarszczaca = findProductByRef(
    products,
    fd.tasmaMarszczacaRef,
    'tasmymarszczace'
  );

  // Extract rings/szelki counts from saved line items when available
  const ringLine = project.lineItems.find((li) =>
    /wbijanie|kółek|kolek/i.test(li.opis || '')
  );
  const parsedRings = ringLine
    ? parseNumberFromRegex(String(ringLine.ilosc ?? ''), /(\d+)/)
    : null;
  const szelkiLine = project.lineItems.find((li) => /szel/i.test(li.opis || ''));
  const parsedSzelki = szelkiLine
    ? parseNumberFromRegex(String(szelkiLine.ilosc ?? ''), /(\d+)/)
    : null;

  const form = buildBaseForm({
    tryb: isShortening ? 'skracanie' : 'szycie',
    kierunekSkracania,
    selectedFabric,
    selectedReadyMade,
    szerokosc: width,
    wysokosc: height,
    iloscZamowienia: Math.max(1, Math.round(Number(fd.iloscZamowienia) || 1)),
    obszycie: fd.obszycie !== undefined && fd.obszycie !== '' ? Number(fd.obszycie) || 0 : 0,
    obszycieGora:
      fd.obszycieGora !== undefined && fd.obszycieGora !== ''
        ? Number(fd.obszycieGora) || 0
        : 0,
    szerokoscSzelki: Number(fd.szerokoscSzelki) || 5,
    wysokoscSzelki: Number(fd.wysokoscSzelki) || 10,
    wysokoscTunelu: Number(fd.wysokoscTunelu) || 8,
    kryza: fd.kryza !== undefined ? String(fd.kryza) : '',
    uwagiKrawcowej: typeof fd.uwagiKrawcowej === 'string' ? fd.uwagiKrawcowej : '',
    zawieszenie,
    pomiarKolka,
    selectedKolka,
    selectedTasmaKolka,
    selectedTasmaMarszczaca,
  });

  return {
    kind: 'curtain',
    type: project.type,
    style: project.style,
    form,
    ringsCount:
      project.style === 'Kółka'
        ? Math.max(2, Math.round(parsedRings || estimateEvenCount(width)))
        : 0,
    szelkiCount:
      project.style === 'Szelki'
        ? Math.max(2, Math.round(parsedSzelki || estimateEvenCount(width)))
        : 0,
  };
}

/**
 * Reconstructs SVG preview parameters for a cart project restored from Firestore
 * (where preview data URLs are intentionally omitted to keep documents compact).
 */
export function buildPreviewFromCartItem(
  item: CartProjectItem,
  products: StoreProduct[] = []
): ReconstructedProjectPreview | null {
  if (item.kind === 'niestandardowa') return null;
  const summary = item.dimensionsSummary || '';

  if (item.kind === 'poszewka') {
    const dimMatch = summary.match(/(\d+(?:[.,]\d+)?)\s*[×x*]\s*(\d+(?:[.,]\d+)?)/i);
    const widthCm = dimMatch ? parseFloat(dimMatch[1].replace(',', '.')) : 40;
    const heightCm = dimMatch ? parseFloat(dimMatch[2].replace(',', '.')) : 40;
    const draftSide = String(item.editDraft?.zipperSide ?? '');
    const zipperSide: ZipperSide =
      draftSide === 'bok' || draftSide === 'dol'
        ? draftSide
        : /bok/i.test(summary)
          ? 'bok'
          : 'dol';
    return {
      kind: 'pillowcase',
      widthCm: Number.isFinite(widthCm) && widthCm > 0 ? widthCm : 40,
      heightCm: Number.isFinite(heightCm) && heightCm > 0 ? heightCm : 40,
      quantity: Math.max(1, item.quantity || 1),
      zipperSide,
    };
  }

  const width =
    Number(item.editDraft?.szerokosc) ||
    parseNumberFromRegex(summary, /Szerokość[^:]*:\s*(\d+(?:[.,]\d+)?)\s*cm/i) ||
    parseNumberFromRegex(item.label, /(\d+(?:[.,]\d+)?)\s*[×x*]\s*\d+/i) ||
    0;
  const height =
    Number(item.editDraft?.wysokosc) ||
    parseNumberFromRegex(summary, /Wysokość[^:]*:\s*(\d+(?:[.,]\d+)?)\s*cm/i) ||
    parseNumberFromRegex(item.label, /\d+\s*[×x*]\s*(\d+(?:[.,]\d+)?)/i) ||
    0;

  if (width <= 0 || height <= 0) return null;

  const obszycie =
    item.editDraft?.obszycie !== undefined
      ? Number(item.editDraft.obszycie) || 0
      : parseNumberFromRegex(summary, /Obszycie dolne:\s*(\d+(?:[.,]\d+)?)\s*cm/i) ?? 0;
  const obszycieGora =
    item.editDraft?.obszycieGora !== undefined
      ? Number(item.editDraft.obszycieGora) || 0
      : parseNumberFromRegex(summary, /Obszycie górne:\s*(\d+(?:[.,]\d+)?)\s*cm/i) ?? 0;
  const wysokoscTunelu =
    item.editDraft?.wysokoscTunelu !== undefined
      ? Number(item.editDraft.wysokoscTunelu) || 0
      : parseNumberFromRegex(summary, /Tunel:\s*(\d+(?:[.,]\d+)?)\s*cm/i) ?? 8;
  const kryzaVal = parseNumberFromRegex(summary, /Kryza:\s*(\d+(?:[.,]\d+)?)/i);
  const szelkiMatch = summary.match(/Szelki:\s*(\d+(?:[.,]\d+)?)\s*[×x*]\s*(\d+(?:[.,]\d+)?)/i);
  const zawieszenie: 'gora' | 'dol' =
    item.editDraft?.zawieszenie === 'dol' || /Zawieszenie:\s*od dołu/i.test(summary)
      ? 'dol'
      : 'gora';
  const pomiarKolka: 'gora' | 'drazek' =
    item.editDraft?.pomiarKolka === 'drazek' || /od górnej krawędzi kółka|od drążka/i.test(summary)
      ? 'drazek'
      : 'gora';

  const summaryRatio = parseRatioFromSummary(summary);
  const tapeLine = item.lineItems.find((li) => li.rowType === 'tasma');
  const foundTape = tapeLine
    ? findProductByRef(products, tapeLine.referencja, 'tasmymarszczace')
    : null;
  const selectedTasmaMarszczaca: StoreProduct | null =
    foundTape ??
    (item.style === 'Taśma' && summaryRatio
      ? {
          id: 'synthetic_tape',
          storeId: '',
          category: 'tasmymarszczace',
          referencja: tapeLine?.referencja || '—',
          opis: tapeLine?.opis || `Taśma marszcząca 1:${summaryRatio}`,
          cena: tapeLine?.cenaJednostkowa || 0,
          marszczenie: summaryRatio,
          rozmiar: '5',
          updatedBy: '',
        }
      : null);

  const ringLine = item.lineItems.find(
    (li) => li.rowType === 'wbijanie_kolek' || li.rowType === 'kolka'
  );
  const szelkiLine = item.lineItems.find((li) => li.rowType === 'szelki');

  const form = buildBaseForm({
    tryb: item.kind === 'skracanie' ? 'skracanie' : 'szycie',
    kierunekSkracania: item.shorteningSide === 'gora' ? 'gora' : 'dol',
    szerokosc: width,
    wysokosc: height,
    iloscZamowienia: Math.max(1, item.quantity || 1),
    obszycie,
    obszycieGora,
    szerokoscSzelki: szelkiMatch ? parseFloat(szelkiMatch[1].replace(',', '.')) || 5 : 5,
    wysokoscSzelki: szelkiMatch ? parseFloat(szelkiMatch[2].replace(',', '.')) || 10 : 10,
    wysokoscTunelu,
    kryza: kryzaVal !== null ? String(kryzaVal) : '',
    uwagiKrawcowej: item.seamstressNotes || '',
    zawieszenie,
    pomiarKolka,
    selectedTasmaMarszczaca,
  });

  return {
    kind: 'curtain',
    type: item.type,
    style: item.style,
    form,
    ringsCount:
      item.style === 'Kółka'
        ? Math.max(2, Math.round(ringLine?.ilosc || estimateEvenCount(width)))
        : 0,
    szelkiCount:
      item.style === 'Szelki'
        ? Math.max(2, Math.round(szelkiLine?.ilosc || estimateEvenCount(width)))
        : 0,
  };
}
