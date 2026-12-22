import type { SavedProjectRecord } from '../types/domain';
import { isSavedCartProject } from './cartHelpers';

export type OrderWorkflowStatus = 'nowe' | 'w_szyciu' | 'gotowe' | 'odebrane';

export type SavedProjectFilterId =
  | 'all'
  | 'active'
  | 'w_szyciu'
  | 'gotowe'
  | 'odebrane'
  | 'archived'
  | 'older_6m'
  | 'cart'
  | 'pillowcase'
  | 'custom';

export type SavedProjectSortId =
  | 'newest'
  | 'oldest'
  | 'amount_desc'
  | 'amount_asc'
  | 'order_number';

export const SIX_MONTHS_MS = 1000 * 60 * 60 * 24 * 182;

export const WORKFLOW_STATUS_META: Record<
  OrderWorkflowStatus,
  { label: string; badgeClass: string }
> = {
  nowe: {
    label: 'Nowe',
    badgeClass: 'text-sky-800 bg-sky-50 border-sky-200',
  },
  w_szyciu: {
    label: 'W szyciu',
    badgeClass: 'text-amber-900 bg-amber-50 border-amber-300',
  },
  gotowe: {
    label: 'Gotowe',
    badgeClass: 'text-emerald-900 bg-emerald-50 border-emerald-300',
  },
  odebrane: {
    label: 'Odebrane',
    badgeClass: 'text-slate-600 bg-slate-100 border-slate-200',
  },
};

export function getProjectWorkflowStatus(p: SavedProjectRecord): OrderWorkflowStatus {
  const raw = String(p.formData?.workflowStatus ?? 'nowe');
  if (raw === 'w_szyciu' || raw === 'gotowe' || raw === 'odebrane') {
    return raw;
  }
  return 'nowe';
}

export function getProjectCustomerLabel(p: SavedProjectRecord): string {
  return String(p.formData?.opisKlienta ?? '').trim();
}

export function getProjectPickupDate(p: SavedProjectRecord): string {
  const raw = String(p.formData?.pickupDate ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : '';
}

export function formatPickupDatePl(dateIso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return '';
  const [y, m, d] = dateIso.split('-');
  return `${d}.${m}.${y}`;
}

export function getProjectTimestampMs(p: SavedProjectRecord): number {
  const ts = p.createdAt;
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export function isProjectOlderThanSixMonths(p: SavedProjectRecord, nowMs = Date.now()): boolean {
  const createdMs = getProjectTimestampMs(p);
  return createdMs > 0 && p.status !== 'archived' && nowMs - createdMs > SIX_MONTHS_MS;
}

export function getProjectServiceBucket(
  p: SavedProjectRecord
): 'koszyk' | 'niestandardowa' | 'poszewka' | 'skracanie' | 'szycie' {
  if (isSavedCartProject(p)) return 'koszyk';
  const tryb = p.formData?.tryb;
  if (tryb === 'niestandardowa') return 'niestandardowa';
  if (tryb === 'poszewka') return 'poszewka';
  if (tryb === 'skracanie') return 'skracanie';
  return 'szycie';
}

export function filterAndSortProjects(
  projects: SavedProjectRecord[],
  options: {
    search: string;
    filter: SavedProjectFilterId;
    sort: SavedProjectSortId;
    nowMs?: number;
  }
): SavedProjectRecord[] {
  const { search, filter, sort, nowMs = Date.now() } = options;
  const q = search.trim().toLowerCase();

  const filtered = projects.filter((p) => {
    const isCartOrder = isSavedCartProject(p);
    const isCustom = p.formData?.tryb === 'niestandardowa';
    const isShortening = p.formData?.tryb === 'skracanie';
    const isPillowcase = p.formData?.tryb === 'poszewka';
    const wf = getProjectWorkflowStatus(p);

    // Filter chip
    if (filter === 'active' && p.status === 'archived') return false;
    if (filter === 'archived' && p.status !== 'archived') return false;
    if (filter === 'older_6m' && !isProjectOlderThanSixMonths(p, nowMs)) return false;
    if (filter === 'cart' && !isCartOrder) return false;
    if (filter === 'pillowcase' && !isPillowcase) return false;
    if (filter === 'custom' && !isCustom) return false;
    if ((filter === 'w_szyciu' || filter === 'gotowe' || filter === 'odebrane') && (p.status === 'archived' || wf !== filter)) {
      return false;
    }

    if (!q) return true;

    const cartText = isCartOrder
      ? `koszyk klienta zbiorcze ${
          Array.isArray(p.formData?.cartProjects)
            ? (p.formData.cartProjects as Array<Record<string, unknown>>)
                .map((c) => `${String(c.label ?? '')} ${String(c.dimensionsSummary ?? '')}`)
                .join(' ')
            : ''
        }`.toLowerCase()
      : '';
    const customText = isCustom
      ? `usługa niestandardowa ${String(p.formData?.customTitle ?? '')} ${String(p.formData?.customDimensions ?? '')}`.toLowerCase()
      : '';
    const pillowText = isPillowcase
      ? `poszewka na suwak ${String(p.formData?.szerokosc ?? '')}x${String(p.formData?.wysokosc ?? '')}`.toLowerCase()
      : '';
    const sideText = isShortening
      ? p.formData?.kierunekSkracania === 'gora'
        ? 'skracanie od góry'
        : 'skracanie od dołu'
      : '';
    const customerLabel = getProjectCustomerLabel(p).toLowerCase();
    const wfLabel = WORKFLOW_STATUS_META[wf].label.toLowerCase();

    return (
      p.orderNumber.includes(q) ||
      p.type.toLowerCase().includes(q) ||
      p.style.toLowerCase().includes(q) ||
      cartText.includes(q) ||
      customText.includes(q) ||
      pillowText.includes(q) ||
      sideText.includes(q) ||
      customerLabel.includes(q) ||
      wfLabel.includes(q) ||
      String(p.formData?.uwagiKrawcowej ?? '').toLowerCase().includes(q)
    );
  });

  return [...filtered].sort((a, b) => {
    if (sort === 'oldest') {
      return getProjectTimestampMs(a) - getProjectTimestampMs(b);
    }
    if (sort === 'amount_desc') {
      return (Number(b.totalAmount) || 0) - (Number(a.totalAmount) || 0);
    }
    if (sort === 'amount_asc') {
      return (Number(a.totalAmount) || 0) - (Number(b.totalAmount) || 0);
    }
    if (sort === 'order_number') {
      return a.orderNumber.localeCompare(b.orderNumber, 'pl', { numeric: true });
    }
    return getProjectTimestampMs(b) - getProjectTimestampMs(a);
  });
}

export function generateSuggestedOrderNumber(existingNumbers: Iterable<string> = []): string {
  const taken = new Set<string>();
  for (const n of existingNumbers) {
    if (/^\d{6}$/.test(n)) taken.add(n);
  }
  const now = new Date();
  const basePrefix = `${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
  for (let attempt = 0; attempt < 40; attempt++) {
    const suffix = String(Math.floor(Math.random() * 100)).padStart(2, '0');
    const candidate = `${basePrefix}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}
