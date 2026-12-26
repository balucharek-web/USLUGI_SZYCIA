import {
  BLUEPRINT_LIMITS,
  clampString,
  type CartProjectItem,
  type CurtainStyle,
  type CurtainType,
  type SavedProjectRecord,
  type ShorteningSide,
} from '../types/domain';
import { formatLineItemQuantity } from './quoteEngine';
import { restoreSavedLineItem } from './savedProjectRestore';

const CART_STORAGE_PREFIX = 'szycieplus_client_cart_v1_';
const CART_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours so abandoned client carts + sketches expire on shared store devices

interface StoredCartEnvelope {
  savedAt: number;
  items: CartProjectItem[];
}

export function isSafeRasterImageDataUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== 'string') return false;
  return /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(url);
}

export function isSavedCartProject(p: SavedProjectRecord | null | undefined): boolean {
  if (!p || !p.formData) return false;
  return p.formData.tryb === 'koszyk' || p.formData.isMultiProjectOrder === true;
}

export function getCartGrandTotal(items: CartProjectItem[]): number {
  return Number(items.reduce((acc, item) => acc + (Number(item.totalAmount) || 0), 0).toFixed(2));
}

export function odmianaProjekt(count: number): string {
  const n = Math.abs(Math.round(count));
  if (n === 1) return 'projekt';
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
    return 'projekty';
  }
  return 'projektów';
}

export function getCartProjectKindLabel(proj: Pick<CartProjectItem, 'kind' | 'type' | 'style' | 'shorteningSide'>): string {
  if (proj.kind === 'niestandardowa') return 'Usługa niestandardowa';
  if (proj.kind === 'poszewka') return 'Poszewka na suwak';
  if (proj.kind === 'skracanie') {
    const side = proj.shorteningSide === 'gora' ? 'od góry' : 'od dołu';
    return `Skracanie gotowca (${side}) · ${proj.type}`;
  }
  return `${proj.type} · ${proj.style}`;
}

/**
 * Returns a clean, non-redundant project title for collective quotes (PDF & A4 print).
 * Avoids duplicate labels such as "Poszewka na suwak (40×40 cm) — Poszewka na suwak".
 */
export function formatCartProjectDisplayTitle(
  proj: Pick<CartProjectItem, 'label' | 'kind' | 'type' | 'style' | 'shorteningSide'>
): string {
  const rawLabel = (proj.label || '').trim();
  const kindLabel = getCartProjectKindLabel(proj);
  if (!rawLabel) return kindLabel;

  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/[·—–-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const normLabel = norm(rawLabel);
  const normKind = norm(kindLabel);

  if (normLabel.includes(normKind)) {
    return rawLabel;
  }

  // Also avoid repeating shortening or custom-service prefix when label already carries it
  if (proj.kind === 'skracanie' && normLabel.startsWith('skracanie')) {
    return rawLabel;
  }
  if (proj.kind === 'niestandardowa' && normLabel.includes('niestandardow')) {
    return rawLabel;
  }

  return `${rawLabel} — ${kindLabel}`;
}


const MAX_CART_PROJECTS_FOR_FIRESTORE = 50;
const MAX_CART_PAYLOAD_BYTES = 900_000; // Leave generous headroom below Firestore 1 MiB hard limit

export function serializeCartForFirestore(items: CartProjectItem[]): {
  type: CurtainType;
  style: CurtainStyle;
  totalAmount: number;
  lineItems: SavedProjectRecord['lineItems'];
  formData: Record<string, unknown>;
} {
  if (items.length > MAX_CART_PROJECTS_FOR_FIRESTORE) {
    throw new Error(
      `Koszyk zawiera za dużo pozycji (${items.length}). Maksymalnie można zapisać ${MAX_CART_PROJECTS_FOR_FIRESTORE} projektów w jednym zleceniu zbiorczym.`
    );
  }

  const first = items[0];
  const type: CurtainType = first?.type === 'Firany' ? 'Firany' : 'Zasłony';
  const validStyles: CurtainStyle[] = ['Kółka', 'Żabki', 'Szelki', 'Taśma', 'Tunel'];
  const style: CurtainStyle =
    first && validStyles.includes(first.style) ? first.style : 'Żabki';

  const totalAmount = getCartGrandTotal(items);

  // Build flattened line items across all cart projects (obeying BLUEPRINT_LIMITS.LINE_ITEMS_MAX = 30)
  const rawFlattened: SavedProjectRecord['lineItems'] = [];
  items.forEach((proj, pIdx) => {
    const prefix = items.length > 1 ? `[#${pIdx + 1} ${clampString(proj.label, 40)}] ` : '';
    proj.lineItems.forEach((li) => {
      rawFlattened.push({
        referencja: clampString(li.referencja || '—', BLUEPRINT_LIMITS.REF_MAX) || '—',
        opis: clampString(`${prefix}${li.opis}`, BLUEPRINT_LIMITS.OPIS_MAX),
        cena: Number(li.cenaJednostkowa) || 0,
        ilosc: formatLineItemQuantity(li),
        suma: Number(li.suma) || 0,
      });
    });
  });

  let lineItems = rawFlattened;
  if (rawFlattened.length > BLUEPRINT_LIMITS.LINE_ITEMS_MAX) {
    const head = rawFlattened.slice(0, BLUEPRINT_LIMITS.LINE_ITEMS_MAX - 1);
    const tail = rawFlattened.slice(BLUEPRINT_LIMITS.LINE_ITEMS_MAX - 1);
    const tailSum = Number(tail.reduce((acc, r) => acc + r.suma, 0).toFixed(2));
    lineItems = [
      ...head,
      {
        referencja: '—',
        opis: `Pozostałe pozycje z koszyka (${tail.length} poz.)`,
        cena: tailSum,
        ilosc: '1 kpl',
        suma: tailSum,
      },
    ];
  }

  const combinedNotes = items
    .map((proj, idx) =>
      proj.seamstressNotes?.trim()
        ? `#${idx + 1} ${proj.label}: ${proj.seamstressNotes.trim()}`
        : ''
    )
    .filter(Boolean)
    .join(' | ')
    .slice(0, BLUEPRINT_LIMITS.UWAGI_MAX);

  // Keep formData compact (<= 40 top-level keys, no heavy base64 images) so Firestore rules always accept it
  const formData: Record<string, unknown> = {
    tryb: 'koszyk',
    isMultiProjectOrder: true,
    projectCount: items.length,
    uwagiKrawcowej: combinedNotes,
    cartProjects: items.map((proj) => ({
      label: clampString(proj.label, 120),
      kind: proj.kind,
      type: proj.type,
      style: proj.style,
      shorteningSide: proj.shorteningSide || 'dol',
      dimensionsSummary: clampString(proj.dimensionsSummary, 240),
      quantity: Math.max(1, Math.round(Number(proj.quantity) || 1)),
      seamstressNotes: clampString(proj.seamstressNotes || '', 260),
      totalAmount: Number(proj.totalAmount) || 0,
      lineItems: proj.lineItems.map((li) => ({
        referencja: clampString(li.referencja || '—', BLUEPRINT_LIMITS.REF_MAX) || '—',
        opis: clampString(li.opis, BLUEPRINT_LIMITS.OPIS_MAX),
        cena: Number(li.cenaJednostkowa) || 0,
        ilosc: formatLineItemQuantity(li),
        suma: Number(li.suma) || 0,
      })),
    })),
  };

  const payloadJson = JSON.stringify({ formData, lineItems });
  const byteSize =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(payloadJson).length
      : payloadJson.length * 2;
  if (byteSize > MAX_CART_PAYLOAD_BYTES) {
    throw new Error(
      'Zlecenie zbiorcze jest zbyt duże do zapisu w jednym dokumencie (przekroczony limit rozmiaru bazy). Podziel projekty na dwa osobne zlecenia.'
    );
  }

  return { type, style, totalAmount, lineItems, formData };
}

export function restoreCartFromSavedProject(project: SavedProjectRecord): CartProjectItem[] {
  const rawCart = project.formData?.cartProjects;
  if (Array.isArray(rawCart) && rawCart.length > 0) {
    return rawCart.map((entry, idx) => {
      const rec = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
      const rawItems = Array.isArray(rec.lineItems) ? rec.lineItems : [];
      const restoredItems = rawItems.map((li, liIdx) => {
        const lRec = (li && typeof li === 'object' ? li : {}) as {
          referencja?: string;
          opis?: string;
          cena?: number;
          ilosc?: string;
          suma?: number;
        };
        return restoreSavedLineItem(
          {
            referencja: String(lRec.referencja ?? '—'),
            opis: String(lRec.opis ?? ''),
            cena: Number(lRec.cena) || 0,
            ilosc: String(lRec.ilosc ?? '1 szt'),
            suma: Number(lRec.suma) || 0,
          },
          liIdx,
          `cart_${idx}`,
          false
        );
      });
      const kindRaw = String(rec.kind ?? 'szycie');
      const kind: CartProjectItem['kind'] =
        kindRaw === 'skracanie' || kindRaw === 'niestandardowa' || kindRaw === 'poszewka'
          ? kindRaw
          : 'szycie';
      const type: CurtainType = rec.type === 'Firany' ? 'Firany' : 'Zasłony';
      const validStyles: CurtainStyle[] = ['Kółka', 'Żabki', 'Szelki', 'Taśma', 'Tunel'];
      const style: CurtainStyle = validStyles.includes(rec.style as CurtainStyle)
        ? (rec.style as CurtainStyle)
        : 'Żabki';
      const shorteningSide: ShorteningSide = rec.shorteningSide === 'gora' ? 'gora' : 'dol';

      return {
        id: `restored_${project.id}_${idx}`,
        label: String(rec.label ?? `Projekt ${idx + 1}`),
        kind,
        type,
        style,
        shorteningSide,
        dimensionsSummary: String(rec.dimensionsSummary ?? ''),
        quantity: Math.max(1, Math.round(Number(rec.quantity) || 1)),
        seamstressNotes: String(rec.seamstressNotes ?? '') || undefined,
        lineItems: restoredItems,
        totalAmount: Number(rec.totalAmount) || 0,
        addedAt: Date.now() + idx,
      };
    });
  }

  // Fallback if legacy record lacks cartProjects array
  return [
    {
      id: `restored_${project.id}_0`,
      label: `${project.type} · ${project.style}`,
      kind: 'szycie',
      type: project.type,
      style: project.style,
      dimensionsSummary: '',
      quantity: 1,
      seamstressNotes:
        typeof project.formData?.uwagiKrawcowej === 'string'
          ? project.formData.uwagiKrawcowej
          : undefined,
      lineItems: project.lineItems.map((li, idx) => restoreSavedLineItem(li, idx, 'cart_0', false)),
      totalAmount: project.totalAmount,
      addedAt: Date.now(),
    },
  ];
}

export function duplicateCartProjectItem(item: CartProjectItem): CartProjectItem {
  const baseLabel = (item.label || 'Projekt').replace(/\s*\(kopia(?:\s+\d+)?\)$/i, '').trim();
  return {
    ...item,
    id: `cart_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    label: `${baseLabel} (kopia)`.slice(0, 80),
    lineItems: item.lineItems.map((li) => ({ ...li })),
    editDraft: item.editDraft ? { ...item.editDraft } : undefined,
    addedAt: Date.now(),
  };
}

function parseStoredCartPayload(raw: string): CartProjectItem[] {
  const parsed: unknown = JSON.parse(raw);
  if (Array.isArray(parsed)) {
    // Legacy format without TTL — return once and re-saved with TTL on next write
    return parsed as CartProjectItem[];
  }
  if (
    parsed &&
    typeof parsed === 'object' &&
    'items' in parsed &&
    Array.isArray((parsed as StoredCartEnvelope).items) &&
    typeof (parsed as StoredCartEnvelope).savedAt === 'number'
  ) {
    const env = parsed as StoredCartEnvelope;
    if (Date.now() - env.savedAt > CART_TTL_MS) {
      return [];
    }
    return env.items;
  }
  return [];
}

function sanitizeCartItemPreviews(items: CartProjectItem[]): CartProjectItem[] {
  return items.map((item) => ({
    ...item,
    previewImageDataUrl: isSafeRasterImageDataUrl(item.previewImageDataUrl)
      ? item.previewImageDataUrl
      : null,
    clientPreviewImageDataUrl: isSafeRasterImageDataUrl(item.clientPreviewImageDataUrl)
      ? item.clientPreviewImageDataUrl
      : null,
  }));
}

export function loadStoreCartFromStorage(storeId: string): CartProjectItem[] {
  const key = `${CART_STORAGE_PREFIX}${storeId}`;
  try {
    const rawLocal = window.localStorage.getItem(key);
    if (rawLocal) {
      const items = parseStoredCartPayload(rawLocal);
      if (items.length === 0) {
        window.localStorage.removeItem(key);
      }
      return sanitizeCartItemPreviews(items);
    }
  } catch {
    // Fall through to legacy sessionStorage
  }

  try {
    const rawSession = window.sessionStorage.getItem(key);
    if (!rawSession) return [];
    const items = sanitizeCartItemPreviews(parseStoredCartPayload(rawSession));
    if (items.length > 0) {
      saveStoreCartToStorage(storeId, items);
    }
    window.sessionStorage.removeItem(key);
    return items;
  } catch {
    return [];
  }
}

export function saveStoreCartToStorage(storeId: string, items: CartProjectItem[]): void {
  const key = `${CART_STORAGE_PREFIX}${storeId}`;
  try {
    if (items.length === 0) {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
      return;
    }
    const cleanItems = sanitizeCartItemPreviews(items);
    const envelope: StoredCartEnvelope = {
      savedAt: Date.now(),
      items: cleanItems,
    };
    window.localStorage.setItem(key, JSON.stringify(envelope));
    window.sessionStorage.removeItem(key);
  } catch {
    // Fallback without heavy preview images if localStorage quota is tight
    try {
      const slim = items.map((item) => ({
        ...item,
        previewImageDataUrl: null,
        clientPreviewImageDataUrl: null,
      }));
      const envelope: StoredCartEnvelope = {
        savedAt: Date.now(),
        items: slim,
      };
      window.localStorage.setItem(key, JSON.stringify(envelope));
      window.sessionStorage.removeItem(key);
    } catch {
      // Ignore storage failures in private browsing
    }
  }
}

export function clearAllStoreCartsFromStorage(): void {
  if (typeof window === 'undefined') return;
  for (const storage of [window.localStorage, window.sessionStorage]) {
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (k && k.startsWith(CART_STORAGE_PREFIX)) {
          toRemove.push(k);
        }
      }
      for (const k of toRemove) {
        storage.removeItem(k);
      }
    } catch {
      // Ignore storage errors
    }
  }
}
