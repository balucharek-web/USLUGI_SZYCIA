import type { CurtainType, ProductCategory, StoreProduct } from '../types/domain';

const RECENT_FABRICS_KEY_PREFIX = 'szycie_recent_fabrics_v1_';
const MAX_RECENT_PER_CATEGORY = 5;

export interface DimensionPreset {
  label: string;
  szerokosc: number;
  wysokosc: number;
}

export const CURTAIN_DIMENSION_PRESETS: readonly DimensionPreset[] = [
  { label: '140×250', szerokosc: 140, wysokosc: 250 },
  { label: '200×250', szerokosc: 200, wysokosc: 250 },
  { label: '300×250', szerokosc: 300, wysokosc: 250 },
  { label: '400×250', szerokosc: 400, wysokosc: 250 },
];

export const SHORTENING_HEIGHT_PRESETS: readonly number[] = [220, 230, 240, 250];

type RecentMap = Partial<Record<ProductCategory, string[]>>;

function getStorageKey(storeId: string): string {
  return `${RECENT_FABRICS_KEY_PREFIX}${storeId || 'default'}`;
}

function readRecentMap(storeId: string): RecentMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(getStorageKey(storeId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as RecentMap;
  } catch {
    return {};
  }
}

function writeRecentMap(storeId: string, map: RecentMap): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(storeId), JSON.stringify(map));
  } catch {
    // Ignore private mode / storage quota errors
  }
}

export function getRecentFabricCategory(type: CurtainType | null): ProductCategory | null {
  if (type === 'Firany') return 'firany';
  if (type === 'Zasłony') return 'zaslony';
  return null;
}

export function recordRecentProduct(storeId: string, product: StoreProduct): void {
  if (!storeId || !product?.referencja) return;
  const category = product.category;
  if (category !== 'zaslony' && category !== 'firany') return;

  const map = readRecentMap(storeId);
  const current = Array.isArray(map[category]) ? map[category]! : [];
  const next = [
    product.referencja,
    ...current.filter((ref) => ref !== product.referencja),
  ].slice(0, MAX_RECENT_PER_CATEGORY);

  writeRecentMap(storeId, { ...map, [category]: next });
}

export function getRecentProductsForCategory(
  storeId: string,
  category: ProductCategory | null,
  catalog: StoreProduct[]
): StoreProduct[] {
  if (!storeId || !category || catalog.length === 0) return [];
  const map = readRecentMap(storeId);
  const refs = Array.isArray(map[category]) ? map[category]! : [];
  if (refs.length === 0) return [];

  const byRef = new Map<string, StoreProduct>();
  for (const p of catalog) {
    if (p.category === category && p.referencja && !byRef.has(p.referencja)) {
      byRef.set(p.referencja, p);
    }
  }

  const resolved: StoreProduct[] = [];
  for (const ref of refs) {
    const match = byRef.get(ref);
    if (match) resolved.push(match);
  }
  return resolved;
}

export function clearAllRecentSelectionsFromStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(RECENT_FABRICS_KEY_PREFIX)) {
        toRemove.push(k);
      }
    }
    for (const k of toRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore storage errors
  }
}
