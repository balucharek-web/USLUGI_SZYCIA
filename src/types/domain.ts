export type CurtainType = 'Firany' | 'Zasłony';
export type CurtainStyle = 'Kółka' | 'Żabki' | 'Szelki' | 'Taśma' | 'Tunel';
export type CalculatorMode = 'szycie' | 'skracanie';
export type ShorteningSide = 'dol' | 'gora';

export type FormulaType = 'zasłony' | 'firany';
export type FormulaStyle = 'kółka' | 'taśma' | 'szelki' | 'zabki' | 'tunel';

export type ProductCategory =
  | 'zaslony'
  | 'firany'
  | 'zaslonygotowe'
  | 'firanygotowe'
  | 'kolkadozaslon'
  | 'tasmykolka'
  | 'tasmymarszczace'
  | 'nici'
  | 'opcjeceny';

export type UserRole = 'viewer' | 'store' | 'admin';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  assignedStoreId?: string;
  email?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoreRecord {
  id: string;
  numer: string;
  nazwa: string;
  active: boolean;
  ownerId: string;
  memberUids: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoreMemberRecord {
  uid: string;
  role: 'store' | 'viewer';
  assignedBy: string;
  createdAt?: unknown;
}

export interface StoreProduct {
  id: string;
  storeId: string;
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
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CalculationFormula {
  id: string;
  scope: 'global' | 'store';
  storeId?: string;
  typ: FormulaType;
  styl: FormulaStyle;
  nazwa: string;
  wzor: string;
  active?: boolean;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SelectedThreadItem {
  id?: string;
  referencja: string;
  ean?: string;
  opis: string;
  kolor?: string;
  cena: number;
  qty: number;
}

export interface QuoteLineItem {
  id: string;
  rowType:
    | 'tkanina'
    | 'gotowiec'
    | 'szycie'
    | 'skracanie'
    | 'wszycie_tasmy'
    | 'tasma'
    | 'kolka'
    | 'wbijanie_kolek'
    | 'szelki'
    | 'nici';
  referencja: string;
  opis: string;
  cenaJednostkowa: number;
  ilosc: number;
  jednostka: string;
  opakowania?: number;
  packSize?: number;
  editableQty: boolean;
  suma: number;
}

export type NumericFormInput = number | '';

export interface CalculatorFormState {
  tryb: CalculatorMode;
  kierunekSkracania: ShorteningSide;
  szerokosc: NumericFormInput;
  wysokosc: NumericFormInput;
  obszycie: NumericFormInput;
  obszycieGora: NumericFormInput;
  szerokoscSzelki: NumericFormInput;
  wysokoscSzelki: NumericFormInput;
  wysokoscTunelu: NumericFormInput;
  zawieszenie: 'gora' | 'dol';
  pomiarKolka: 'drazek' | 'gora';
  kryza: string;
  uwagiKrawcowej: string;
  iloscZamowienia: NumericFormInput;
  selectedFabric: StoreProduct | null;
  selectedReadyMade?: StoreProduct | null;
  selectedTasmaKolka: StoreProduct | null;
  selectedKolka: StoreProduct | null;
  selectedTasmaMarszczaca: StoreProduct | null;
  selectedNici: SelectedThreadItem[];
}

export interface SavedProjectRecord {
  id: string;
  storeId: string;
  orderNumber: string;
  type: CurtainType;
  style: CurtainStyle;
  storeName: string;
  status: 'active' | 'archived';
  formData: Record<string, unknown>;
  lineItems: Array<{
    referencja: string;
    opis: string;
    cena: number;
    ilosc: string;
    suma: number;
  }>;
  totalAmount: number;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartProjectItem {
  id: string;
  label: string;
  kind: 'szycie' | 'skracanie' | 'poszewka' | 'niestandardowa';
  type: CurtainType;
  style: CurtainStyle;
  shorteningSide?: ShorteningSide;
  dimensionsSummary: string;
  quantity: number;
  seamstressNotes?: string;
  lineItems: QuoteLineItem[];
  totalAmount: number;
  previewImageDataUrl?: string | null;
  clientPreviewImageDataUrl?: string | null;
  previewAspectRatio?: number;
  editDraft?: Record<string, unknown>;
  addedAt: number;
}

export type AdminFormNoteKey =
  | 'calculator'
  | 'pillowcase'
  | 'custom_service'
  | `${'szycie' | 'skracanie'}_${'firany' | 'zaslony'}_${'kolka' | 'zabki' | 'szelki' | 'tasma' | 'tunel'}`;

export const ADMIN_NOTE_KEY_REGEX =
  /^(calculator|pillowcase|custom_service|(szycie|skracanie)_(firany|zaslony)_(kolka|zabki|szelki|tasma|tunel))$/;

export function buildCalculatorAdminNoteKey(
  mode: CalculatorMode,
  type: CurtainType | null,
  style: CurtainStyle | null
): AdminFormNoteKey {
  if (!type || !style) return 'calculator';
  const modeSlug: 'szycie' | 'skracanie' = mode === 'skracanie' ? 'skracanie' : 'szycie';
  const typeSlug: 'firany' | 'zaslony' = type === 'Firany' ? 'firany' : 'zaslony';
  let styleSlug: 'kolka' | 'zabki' | 'szelki' | 'tasma' | 'tunel';
  if (style === 'Kółka') styleSlug = 'kolka';
  else if (style === 'Żabki') styleSlug = 'zabki';
  else if (style === 'Szelki') styleSlug = 'szelki';
  else if (style === 'Taśma') styleSlug = 'tasma';
  else styleSlug = 'tunel';
  return `${modeSlug}_${typeSlug}_${styleSlug}`;
}

export interface AdminFormNoteRecord {
  storeId: string;
  noteKey: AdminFormNoteKey;
  text: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  reportId?: string;
  isPublicReport?: boolean;
}

export interface PublicAdminNoteRecord {
  reportId: string;
  storeId: string;
  noteKey: AdminFormNoteKey;
  text: string;
  source: 'kiosk';
  createdAt?: unknown;
}

// Blueprint validation constants — kept strictly synchronized with firebase-blueprint.json & firestore.rules
export const BLUEPRINT_LIMITS = {
  ID_MAX: 128,
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  STORE_NUMER_MAX: 10,
  STORE_NUMER_REGEX: /^[A-Za-z0-9_-]+$/,
  STORE_NAZWA_MAX: 120,
  STORE_MEMBERS_MAX: 25,
  DISPLAY_NAME_MAX: 120,
  REF_MAX: 64,
  EAN_MAX: 64,
  OPIS_MAX: 300,
  NAZWA_MAX: 160,
  ROZMIAR_MAX: 32,
  KOLOR_MAX: 80,
  FORMULA_NAME_MAX: 100,
  FORMULA_EXPR_MAX: 500,
  ORDER_NUMBER_REGEX: /^[0-9]{6}$/,
  LINE_ITEMS_MAX: 30,
  UWAGI_MAX: 500,
  ADMIN_NOTE_MAX: 1000,
  PUBLIC_ADMIN_NOTE_MIN: 3,
  PUBLIC_ADMIN_NOTE_MAX: 500,
  MAX_PRICE: 100000,
} as const;

export const CATEGORY_META: Record<
  ProductCategory,
  { label: string; shortLabel: string; supportsCsv: boolean }
> = {
  zaslony: { label: 'Zasłony', shortLabel: 'Zasłony', supportsCsv: true },
  firany: { label: 'Firany', shortLabel: 'Firany', supportsCsv: true },
  zaslonygotowe: { label: 'Zasłony gotowe', shortLabel: 'Zasłony got.', supportsCsv: true },
  firanygotowe: { label: 'Firany gotowe', shortLabel: 'Firany got.', supportsCsv: true },
  tasmymarszczace: { label: 'Taśmy marszczące', shortLabel: 'Taśmy', supportsCsv: true },
  nici: { label: 'Nici', shortLabel: 'Nici', supportsCsv: true },
  kolkadozaslon: { label: 'Kółka do zasłon', shortLabel: 'Kółka', supportsCsv: true },
  tasmykolka: { label: 'Taśmy do kółek', shortLabel: 'Taśmy kółka', supportsCsv: false },
  opcjeceny: { label: 'Cennik usług', shortLabel: 'Ceny', supportsCsv: false },
};

export function normalizeTypeToFormula(type: CurtainType): FormulaType {
  return type.toLowerCase() === 'firany' ? 'firany' : 'zasłony';
}

export function normalizeStyleToFormula(style: CurtainStyle): FormulaStyle {
  const s = style.toLowerCase();
  if (s === 'kółka') return 'kółka';
  if (s === 'taśma') return 'taśma';
  if (s === 'szelki') return 'szelki';
  if (s === 'tunel') return 'tunel';
  return 'zabki';
}

export function clampString(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

export function clampNumber(val: unknown, min: number, max: number): number {
  const n = typeof val === 'number' ? val : parseFloat(String(val ?? '').replace(',', '.'));
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}
