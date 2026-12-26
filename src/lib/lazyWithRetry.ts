import { lazy, type ComponentType, type LazyExoticComponent } from 'react';

const RELOAD_STORAGE_KEY = 'szycie_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 15_000;

export function isDynamicImportError(error: unknown): boolean {
  const message =
    error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '');
  return (
    /Failed to fetch dynamically imported module/i.test(message) ||
    /Loading chunk [\w-]+ failed/i.test(message) ||
    /Importing a module script failed/i.test(message) ||
    /Unable to preload CSS/i.test(message) ||
    /error loading dynamically imported module/i.test(message)
  );
}

function canAttemptAutoReload(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(RELOAD_STORAGE_KEY);
    if (!raw) return true;
    const lastTs = Number(raw);
    if (!Number.isFinite(lastTs)) return true;
    return Date.now() - lastTs > RELOAD_COOLDOWN_MS;
  } catch {
    // If sessionStorage is unavailable, do not auto-reload (avoid reload loops).
    return false;
  }
}

function markAutoReload(): void {
  try {
    window.sessionStorage.setItem(RELOAD_STORAGE_KEY, String(Date.now()));
  } catch {
    // Ignore storage errors
  }
}

function clearAutoReloadMark(): void {
  try {
    window.sessionStorage.removeItem(RELOAD_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}

/**
 * Wraps `React.lazy` with resilience against transient network failures and stale
 * module URLs (e.g. after a rebuild or dev server restart with HMR disabled).
 *
 * Performs up to `retries` quick retries, and if a dynamic import error persists,
 * triggers at most one guarded `window.location.reload()` (15s cooldown) so the
 * browser clears any cached rejected module graph and loads fresh assets.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- required for React.lazy component prop contravariance
export function lazyWithRetry<T extends ComponentType<any>>(
  factory: () => Promise<{ default: T }>,
  options: { retries?: number; retryDelayMs?: number } = {}
): LazyExoticComponent<T> {
  const retries = options.retries ?? 1;
  const retryDelayMs = options.retryDelayMs ?? 350;

  return lazy(async () => {
    let lastError: unknown;

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        const mod = await factory();
        clearAutoReloadMark();
        return mod;
      } catch (err) {
        lastError = err;
        if (!isDynamicImportError(err)) {
          throw err;
        }
        if (attempt < retries) {
          await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (attempt + 1)));
        }
      }
    }

    const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
    if (isDynamicImportError(lastError) && isOnline && canAttemptAutoReload()) {
      markAutoReload();
      window.location.reload();
      // Keep Suspense fallback visible while browser reloads instead of flashing ErrorBoundary.
      return new Promise<{ default: T }>(() => {});
    }

    throw lastError;
  });
}
