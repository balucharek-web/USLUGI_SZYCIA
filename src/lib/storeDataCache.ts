import type { CalculationFormula, StoreProduct } from '../types/domain';

interface CacheEntry<T> {
  data: T;
  expiresAt: number;
}

const DEFAULT_TTL_MS = 2 * 60 * 1000; // 2 minutes (with manual force-refresh available anytime)
const STORAGE_PREFIX = 'szycie_cache_v1_';

const memoryProducts = new Map<string, CacheEntry<StoreProduct[]>>();
const memoryFormulas = new Map<string, CacheEntry<CalculationFormula[]>>();

function readSession<T>(key: string): CacheEntry<T> | null {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= Date.now()) {
      window.sessionStorage.removeItem(STORAGE_PREFIX + key);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeSession<T>(key: string, entry: CacheEntry<T>): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry));
  } catch {
    // Ignore storage quota / private mode failures; memory cache still works
  }
}

function removeSession(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.removeItem(STORAGE_PREFIX + key);
  } catch {
    // Ignore
  }
}

export function getCachedStoreProducts(storeId: string): StoreProduct[] | null {
  const mem = memoryProducts.get(storeId);
  if (mem && mem.expiresAt > Date.now()) {
    return mem.data;
  }
  const sess = readSession<StoreProduct[]>(`products_${storeId}`);
  if (sess) {
    memoryProducts.set(storeId, sess);
    return sess.data;
  }
  return null;
}

export function setCachedStoreProducts(
  storeId: string,
  products: StoreProduct[],
  ttlMs = DEFAULT_TTL_MS
): void {
  const entry: CacheEntry<StoreProduct[]> = {
    data: products,
    expiresAt: Date.now() + ttlMs,
  };
  memoryProducts.set(storeId, entry);
  writeSession(`products_${storeId}`, entry);
}

export function invalidateStoreProductsCache(storeId: string): void {
  memoryProducts.delete(storeId);
  removeSession(`products_${storeId}`);
}

export function getCachedStoreFormulas(storeId: string): CalculationFormula[] | null {
  const mem = memoryFormulas.get(storeId);
  if (mem && mem.expiresAt > Date.now()) {
    return mem.data;
  }
  const sess = readSession<CalculationFormula[]>(`formulas_${storeId}`);
  if (sess) {
    memoryFormulas.set(storeId, sess);
    return sess.data;
  }
  return null;
}

export function setCachedStoreFormulas(
  storeId: string,
  formulas: CalculationFormula[],
  ttlMs = DEFAULT_TTL_MS
): void {
  const entry: CacheEntry<CalculationFormula[]> = {
    data: formulas,
    expiresAt: Date.now() + ttlMs,
  };
  memoryFormulas.set(storeId, entry);
  writeSession(`formulas_${storeId}`, entry);
}

export function invalidateStoreFormulasCache(storeId: string): void {
  memoryFormulas.delete(storeId);
  removeSession(`formulas_${storeId}`);
}

export function invalidateAllStoreCaches(storeId?: string): void {
  if (storeId) {
    invalidateStoreProductsCache(storeId);
    invalidateStoreFormulasCache(storeId);
    return;
  }
  memoryProducts.clear();
  memoryFormulas.clear();
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && k.startsWith(STORAGE_PREFIX)) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        window.sessionStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore
  }
}
