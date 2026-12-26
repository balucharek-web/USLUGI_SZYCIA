import {
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  isStoreLoginEmail,
  OperationType,
} from '../lib/firebase';
import {
  BLUEPRINT_LIMITS,
  clampNumber,
  clampString,
  type AdminFormNoteKey,
  type AdminFormNoteRecord,
  type CalculationFormula,
  type FormulaStyle,
  type FormulaType,
  type ProductCategory,
  type SavedProjectRecord,
  type StoreMemberRecord,
  type StoreProduct,
  type StoreRecord,
  type UserProfile,
  type UserRole,
} from '../types/domain';
import { DEFAULT_PILLOWCASE_SERVICE_SEED } from '../lib/pillowcaseSeed';
import { normalizeFormulaExpression } from '../lib/safeMathParser';
import { normalizeShorteningServiceName } from '../lib/tailorChecks';
import {
  getCachedStoreFormulas,
  getCachedStoreProducts,
  invalidateAllStoreCaches,
  invalidateStoreFormulasCache,
  invalidateStoreProductsCache,
  setCachedStoreFormulas,
  setCachedStoreProducts,
} from '../lib/storeDataCache';
import { deduplicateCsvProducts, type ParsedCsvProduct } from '../lib/csvParser';
import { makeChronologicalProjectId } from '../lib/savedProjectRestore';
import type { SqlMigrationData, SqlParsedProduct } from '../lib/sqlDumpParser';

export { makeChronologicalProjectId };

export function makeSafeDocId(prefix: string): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'doc';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${cleanPrefix}_${rand}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);
}

function isTransientOfflineError(err: unknown): boolean {
  const code = (err as { code?: string })?.code || '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    code === 'unavailable' ||
    msg.includes('client is offline') ||
    msg.includes('could not reach cloud firestore')
  );
}

async function withTransientRetry<T>(fn: () => Promise<T>, delays = [500, 1400]): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (!isTransientOfflineError(err) || attempt === delays.length) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
  throw lastErr;
}

// ============================================================================
// USER PROFILE, ADMIN STATUS & PRIVATE INFO
// ============================================================================

export async function ensureUserAccountRecords(params: {
  uid: string;
  email: string;
  displayName: string;
}): Promise<{ profile: UserProfile | null; isAdmin: boolean }> {
  const { uid, email, displayName } = params;
  const safeName =
    clampString(displayName || email.split('@')[0] || 'Użytkownik', BLUEPRINT_LIMITS.DISPLAY_NAME_MAX) ||
    'Użytkownik';

  // Store accounts (sklep.<numer>@uslugi-szycia.local) are provisioned exclusively by Admin
  // and are NEVER admins. Read their pre-assigned /users/{uid} record directly.
  if (isStoreLoginEmail(email)) {
    const userRef = doc(db, 'users', uid);
    try {
      const userSnap = await withTransientRetry(() => getDoc(userRef));
      if (!userSnap.exists()) {
        return { profile: null, isAdmin: false };
      }
      const data = userSnap.data() as UserProfile;
      return {
        profile: {
          uid: data.uid,
          displayName: data.displayName,
          role: data.role === 'store' ? 'store' : 'viewer',
          assignedStoreId: data.assignedStoreId,
          email,
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        },
        isAdmin: false,
      };
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }
  }

  const isBootstrapped = email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  let isAdmin = isBootstrapped;

  // 1. Check /admins/{uid} (only verified Google accounts can pass admin checks)
  const adminRef = doc(db, 'admins', uid);
  try {
    const adminSnap = await withTransientRetry(() => getDoc(adminRef));
    if (adminSnap.exists()) {
      isAdmin = true;
    } else if (isBootstrapped) {
      await setDoc(adminRef, {
        uid,
        displayName: safeName,
        createdAt: serverTimestamp(),
      });
      isAdmin = true;
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `admins/${uid}`);
  }

  // Only verified administrators may sign in with Google
  if (!isAdmin) {
    return { profile: null, isAdmin: false };
  }

  // 2. Ensure /users/{uid}
  const userRef = doc(db, 'users', uid);
  let profile: UserProfile;
  try {
    const userSnap = await withTransientRetry(() => getDoc(userRef));
    if (!userSnap.exists()) {
      const payload: Record<string, unknown> = {
        uid,
        displayName: safeName,
        role: 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(userRef, payload);
      profile = {
        uid,
        displayName: safeName,
        role: 'admin',
        email,
      };
    } else {
      const data = userSnap.data() as UserProfile;
      profile = {
        uid: data.uid,
        displayName: data.displayName,
        role: 'admin',
        assignedStoreId: data.assignedStoreId,
        email,
        createdAt: data.createdAt,
        updatedAt: data.updatedAt,
      };
      if (data.role !== 'admin') {
        await updateDoc(userRef, {
          role: 'admin',
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }

  // 3. Ensure /users/{uid}/private/info
  const privateRef = doc(db, 'users', uid, 'private', 'info');
  try {
    const privSnap = await withTransientRetry(() => getDoc(privateRef));
    if (!privSnap.exists()) {
      await setDoc(privateRef, {
        uid,
        email: clampString(email, 254),
        updatedAt: serverTimestamp(),
      });
    } else if (privSnap.data()?.email !== email) {
      await updateDoc(privateRef, {
        email: clampString(email, 254),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/private/info`);
  }

  return { profile, isAdmin: true };
}

export async function linkStoreLoginAccountAdmin(params: {
  store: StoreRecord;
  storeAuthUid: string;
  storeEmail: string;
  adminUid: string;
}): Promise<void> {
  const { store, storeAuthUid, storeEmail, adminUid } = params;
  const displayName = clampString(
    `Sklep ${store.numer} ${store.nazwa}`,
    BLUEPRINT_LIMITS.DISPLAY_NAME_MAX
  );

  try {
    // 1. Create /users/{storeAuthUid} strictly scoped to this single store
    await setDoc(doc(db, 'users', storeAuthUid), {
      uid: storeAuthUid,
      displayName,
      role: 'store',
      assignedStoreId: store.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // 2. Store synthetic login identifier in isolated private/info
    await setDoc(doc(db, 'users', storeAuthUid, 'private', 'info'), {
      uid: storeAuthUid,
      email: clampString(storeEmail, 254),
      updatedAt: serverTimestamp(),
    });

    // 3. Grant editor membership ONLY on this store
    await setDoc(doc(db, 'stores', store.id, 'members', storeAuthUid), {
      uid: storeAuthUid,
      role: 'store',
      assignedBy: adminUid,
      createdAt: serverTimestamp(),
    });

    // 4. Add UID to store memberUids array
    await updateDoc(doc(db, 'stores', store.id), {
      memberUids: arrayUnion(storeAuthUid),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stores/${store.id}/members/${storeAuthUid}`);
  }
}

export async function listAllUsersAdmin(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(query(collection(db, 'users'), limit(150)));
    const profiles: UserProfile[] = [];
    const CHUNK_SIZE = 10;
    for (let i = 0; i < snap.docs.length; i += CHUNK_SIZE) {
      const chunk = snap.docs.slice(i, i + CHUNK_SIZE);
      const batchProfiles = await Promise.all(
        chunk.map(async (d): Promise<UserProfile> => {
          const data = d.data() as UserProfile;
          let email: string | undefined;
          try {
            const privSnap = await getDoc(doc(db, 'users', d.id, 'private', 'info'));
            if (privSnap.exists()) {
              email = String(privSnap.data().email ?? '');
            }
          } catch {
            // Ignore missing private info doc
          }
          return {
            ...data,
            uid: d.id,
            email,
          };
        })
      );
      profiles.push(...batchProfiles);
    }
    return profiles.sort((a, b) => a.displayName.localeCompare(b.displayName, 'pl'));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function updateUserRoleAndStoreAdmin(params: {
  targetUser: UserProfile;
  newRole: UserRole;
  newAssignedStoreId: string | null;
  adminUid: string;
}): Promise<void> {
  const { targetUser, newRole, newAssignedStoreId, adminUid } = params;
  const targetUid = targetUser.uid;
  const prevStoreId = targetUser.assignedStoreId || null;

  try {
    // Gather current state first so all dependent updates commit atomically in a single writeBatch
    const adminRef = doc(db, 'admins', targetUid);
    const adminSnap = await withTransientRetry(() => getDoc(adminRef));

    let prevStoreExists = false;
    let prevMemberExists = false;
    if (prevStoreId && prevStoreId !== newAssignedStoreId) {
      try {
        const prevStoreSnap = await withTransientRetry(() =>
          getDoc(doc(db, 'stores', prevStoreId))
        );
        prevStoreExists = prevStoreSnap.exists();
        if (prevStoreExists) {
          const oldMemberSnap = await withTransientRetry(() =>
            getDoc(doc(db, 'stores', prevStoreId, 'members', targetUid))
          );
          prevMemberExists = oldMemberSnap.exists();
        }
      } catch {
        // Store might have been deleted or become inaccessible
      }
    }

    let newMemberExists = false;
    if (newAssignedStoreId) {
      const memberSnap = await withTransientRetry(() =>
        getDoc(doc(db, 'stores', newAssignedStoreId, 'members', targetUid))
      );
      newMemberExists = memberSnap.exists();
    }

    const batch = writeBatch(db);

    // 1. Update /users/{uid}
    const userPayload: Record<string, unknown> = {
      role: newRole,
      updatedAt: serverTimestamp(),
    };
    if (newAssignedStoreId) {
      userPayload.assignedStoreId = newAssignedStoreId;
    } else {
      userPayload.assignedStoreId = deleteField();
    }
    batch.update(doc(db, 'users', targetUid), userPayload);

    // 2. Sync /admins/{uid}
    if (newRole === 'admin') {
      if (!adminSnap.exists()) {
        batch.set(adminRef, {
          uid: targetUid,
          displayName: clampString(targetUser.displayName, BLUEPRINT_LIMITS.DISPLAY_NAME_MAX),
          createdAt: serverTimestamp(),
        });
      }
    } else if (adminSnap.exists() && targetUid !== adminUid) {
      batch.delete(adminRef);
    }

    // 3. Remove from previous store if store changed and still exists
    if (prevStoreId && prevStoreId !== newAssignedStoreId && prevStoreExists) {
      batch.update(doc(db, 'stores', prevStoreId), {
        memberUids: arrayRemove(targetUid),
        updatedAt: serverTimestamp(),
      });
      if (prevMemberExists) {
        batch.delete(doc(db, 'stores', prevStoreId, 'members', targetUid));
      }
    }

    // 4. Add/update in new store if assigned
    if (newAssignedStoreId) {
      batch.update(doc(db, 'stores', newAssignedStoreId), {
        memberUids: arrayUnion(targetUid),
        updatedAt: serverTimestamp(),
      });
      const memberRef = doc(db, 'stores', newAssignedStoreId, 'members', targetUid);
      const memberRole: 'store' | 'viewer' = newRole === 'viewer' ? 'viewer' : 'store';
      if (newMemberExists) {
        batch.update(memberRef, {
          role: memberRole,
          assignedBy: adminUid,
        });
      } else {
        batch.set(memberRef, {
          uid: targetUid,
          role: memberRole,
          assignedBy: adminUid,
          createdAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`);
  }
}

// ============================================================================
// STORES
// ============================================================================

export async function listPublicActiveStores(): Promise<StoreRecord[]> {
  try {
    const q = query(collection(db, 'stores'), where('active', '==', true), limit(100));
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StoreRecord, 'id'>) }))
      .sort((a, b) => a.numer.localeCompare(b.numer, 'pl', { numeric: true }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stores');
  }
}

export async function listStores(uid: string, isAdmin: boolean): Promise<StoreRecord[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'stores'), limit(100))
      : query(collection(db, 'stores'), where('memberUids', 'array-contains', uid), limit(50));
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<StoreRecord, 'id'>) }))
      .sort((a, b) => a.numer.localeCompare(b.numer, 'pl', { numeric: true }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'stores');
  }
}

export async function createStoreAdmin(params: {
  numer: string;
  nazwa: string;
  adminUid: string;
}): Promise<StoreRecord> {
  const numer = clampString(params.numer, BLUEPRINT_LIMITS.STORE_NUMER_MAX).replace(/[^A-Za-z0-9_-]/g, '');
  const nazwa = clampString(params.nazwa, BLUEPRINT_LIMITS.STORE_NAZWA_MAX);
  if (!numer || !nazwa) {
    throw new Error('Podaj poprawny numer oraz nazwę sklepu.');
  }
  const storeId = `store_${numer}`.slice(0, BLUEPRINT_LIMITS.ID_MAX);
  const storeRef = doc(db, 'stores', storeId);
  try {
    await setDoc(storeRef, {
      numer,
      nazwa,
      active: true,
      ownerId: params.adminUid,
      memberUids: [params.adminUid],
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: storeId,
      numer,
      nazwa,
      active: true,
      ownerId: params.adminUid,
      memberUids: [params.adminUid],
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stores/${storeId}`);
  }
}

export async function updateStoreAdmin(
  storeId: string,
  updates: { numer?: string; nazwa?: string; active?: boolean }
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.numer !== undefined) {
    payload.numer = clampString(updates.numer, BLUEPRINT_LIMITS.STORE_NUMER_MAX).replace(/[^A-Za-z0-9_-]/g, '');
  }
  if (updates.nazwa !== undefined) {
    payload.nazwa = clampString(updates.nazwa, BLUEPRINT_LIMITS.STORE_NAZWA_MAX);
  }
  if (updates.active !== undefined) {
    payload.active = Boolean(updates.active);
  }
  try {
    await updateDoc(doc(db, 'stores', storeId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stores/${storeId}`);
  }
}

async function deleteStoreSubcollectionInBatches(
  storeId: string,
  subcollection: 'products' | 'formulas' | 'projects' | 'members' | 'adminNotes' | 'publicAdminNotes'
): Promise<void> {
  const BATCH_LIMIT = 400;
  const colRef = collection(db, 'stores', storeId, subcollection);
  while (true) {
    // products, formulas, projects, and adminNotes require where('storeId', '==', storeId) to satisfy firestore.rules
    const q =
      subcollection === 'members'
        ? query(colRef, limit(BATCH_LIMIT))
        : query(colRef, where('storeId', '==', storeId), limit(BATCH_LIMIT));
    const snap = await getDocs(q);
    if (snap.empty) break;

    const batch = writeBatch(db);
    for (const d of snap.docs) {
      batch.delete(d.ref);
    }
    await batch.commit();

    if (snap.size < BATCH_LIMIT) break;
  }
}

export async function deleteStoreAdmin(storeId: string): Promise<void> {
  try {
    await Promise.all([
      deleteStoreSubcollectionInBatches(storeId, 'products'),
      deleteStoreSubcollectionInBatches(storeId, 'formulas'),
      deleteStoreSubcollectionInBatches(storeId, 'projects'),
      deleteStoreSubcollectionInBatches(storeId, 'members'),
      deleteStoreSubcollectionInBatches(storeId, 'adminNotes'),
      deleteStoreSubcollectionInBatches(storeId, 'publicAdminNotes'),
    ]);

    // Clear orphaned assignedStoreId references on /users docs so deleted store accounts cannot point to a missing store
    const usersSnap = await getDocs(
      query(collection(db, 'users'), where('assignedStoreId', '==', storeId), limit(100))
    );
    if (!usersSnap.empty) {
      const userBatch = writeBatch(db);
      for (const uDoc of usersSnap.docs) {
        const uData = uDoc.data() as UserProfile;
        userBatch.update(uDoc.ref, {
          assignedStoreId: deleteField(),
          role: uData.role === 'admin' ? 'admin' : 'viewer',
          updatedAt: serverTimestamp(),
        });
      }
      await userBatch.commit();
    }

    await deleteDoc(doc(db, 'stores', storeId));
    invalidateAllStoreCaches(storeId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `stores/${storeId}`);
  }
}

export async function getStoreMemberRecord(
  storeId: string,
  uid: string
): Promise<StoreMemberRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'stores', storeId, 'members', uid));
    return snap.exists() ? (snap.data() as StoreMemberRecord) : null;
  } catch {
    return null;
  }
}

// ============================================================================
// STORE PRODUCTS
// ============================================================================

export async function listStoreProducts(
  storeId: string,
  forceRefresh = false
): Promise<StoreProduct[]> {
  if (!forceRefresh) {
    const cached = getCachedStoreProducts(storeId);
    if (cached) return cached;
  }
  try {
    const q = query(
      collection(db, 'stores', storeId, 'products'),
      where('storeId', '==', storeId),
      limit(5000)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    if (snap.docs.length >= 5000) {
      console.warn(
        `[Firestore] listStoreProducts(${storeId}) osiągnęło limit 5000 produktów — część starszych pozycji może nie zostać wczytana.`
      );
    }
    const items = snap.docs.map((d) => {
      const data = d.data() as Omit<StoreProduct, 'id'>;
      const item: StoreProduct = {
        id: d.id,
        ...data,
      };
      if (item.category === 'opcjeceny' && item.nazwa) {
        item.nazwa = normalizeShorteningServiceName(item.nazwa);
      }
      return item;
    });

    // Ensure every store automatically has the Poszewka na suwak service available in Cennik usług
    const hasPillowcaseService = items.some((p) => {
      if (p.category !== 'opcjeceny') return false;
      const lowerName = `${p.nazwa || ''} ${p.opis || ''}`.toLowerCase();
      return (
        p.id === DEFAULT_PILLOWCASE_SERVICE_SEED.id ||
        p.referencja.trim() === DEFAULT_PILLOWCASE_SERVICE_SEED.referencja ||
        lowerName.includes('poszewk') ||
        lowerName.includes('suwak')
      );
    });
    if (!hasPillowcaseService) {
      items.push({
        ...DEFAULT_PILLOWCASE_SERVICE_SEED,
        storeId,
        updatedBy: 'system',
      });
    }

    setCachedStoreProducts(storeId, items);
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `stores/${storeId}/products`);
  }
}

export async function createStoreProduct(params: {
  storeId: string;
  category: ProductCategory;
  uid: string;
  data: {
    referencja: string;
    ean?: string;
    opis?: string;
    nazwa?: string;
    cena: number;
    rozmiar?: string;
    ilosc?: number;
    kolor?: string;
    marszczenie?: number;
  };
  customId?: string;
}): Promise<StoreProduct> {
  const { storeId, category, uid, data, customId } = params;
  const productId = customId && BLUEPRINT_LIMITS.ID_REGEX.test(customId)
    ? customId.slice(0, BLUEPRINT_LIMITS.ID_MAX)
    : makeSafeDocId(category.slice(0, 4));

  const payload: Record<string, unknown> = {
    storeId,
    category,
    referencja: clampString(data.referencja, BLUEPRINT_LIMITS.REF_MAX),
    cena: clampNumber(data.cena, 0, BLUEPRINT_LIMITS.MAX_PRICE),
    updatedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (data.ean !== undefined && data.ean !== '') payload.ean = clampString(data.ean, BLUEPRINT_LIMITS.EAN_MAX);
  if (data.opis !== undefined && data.opis !== '') payload.opis = clampString(data.opis, BLUEPRINT_LIMITS.OPIS_MAX);
  if (data.nazwa !== undefined && data.nazwa !== '') payload.nazwa = clampString(data.nazwa, BLUEPRINT_LIMITS.NAZWA_MAX);
  if (data.rozmiar !== undefined && data.rozmiar !== '') payload.rozmiar = clampString(data.rozmiar, BLUEPRINT_LIMITS.ROZMIAR_MAX);
  if (data.ilosc !== undefined && Number.isFinite(data.ilosc)) payload.ilosc = clampNumber(data.ilosc, 0, 10000);
  if (data.kolor !== undefined && data.kolor !== '') payload.kolor = clampString(data.kolor, BLUEPRINT_LIMITS.KOLOR_MAX);
  if (data.marszczenie !== undefined && Number.isFinite(data.marszczenie)) {
    payload.marszczenie = clampNumber(data.marszczenie, 0, 20);
  }

  try {
    await setDoc(doc(db, 'stores', storeId, 'products', productId), payload);
    invalidateStoreProductsCache(storeId);
    return {
      id: productId,
      storeId,
      category,
      referencja: payload.referencja as string,
      ean: payload.ean as string | undefined,
      opis: payload.opis as string | undefined,
      nazwa: payload.nazwa as string | undefined,
      cena: payload.cena as number,
      rozmiar: payload.rozmiar as string | undefined,
      ilosc: payload.ilosc as number | undefined,
      kolor: payload.kolor as string | undefined,
      marszczenie: payload.marszczenie as number | undefined,
      updatedBy: uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stores/${storeId}/products/${productId}`);
  }
}

export async function updateStoreProduct(params: {
  storeId: string;
  productId: string;
  category: ProductCategory;
  uid: string;
  isAdmin: boolean;
  updates: Partial<{
    referencja: string;
    ean: string;
    opis: string;
    nazwa: string;
    cena: number;
    rozmiar: string;
    ilosc: number;
    kolor: string;
    marszczenie: number;
  }>;
}): Promise<void> {
  const { storeId, productId, category, uid, isAdmin, updates } = params;
  const payload: Record<string, unknown> = {
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };

  if (updates.referencja !== undefined) {
    payload.referencja = clampString(updates.referencja, BLUEPRINT_LIMITS.REF_MAX);
  }
  if (updates.cena !== undefined) {
    payload.cena = clampNumber(updates.cena, 0, BLUEPRINT_LIMITS.MAX_PRICE);
  }

  // Enforce opcjeceny admin-only lock matching firestore.rules
  if (category !== 'opcjeceny' || isAdmin) {
    if (updates.ean !== undefined) payload.ean = clampString(updates.ean, BLUEPRINT_LIMITS.EAN_MAX);
    if (updates.opis !== undefined) payload.opis = clampString(updates.opis, BLUEPRINT_LIMITS.OPIS_MAX);
    if (updates.nazwa !== undefined) payload.nazwa = clampString(updates.nazwa, BLUEPRINT_LIMITS.NAZWA_MAX);
    if (updates.rozmiar !== undefined) payload.rozmiar = clampString(updates.rozmiar, BLUEPRINT_LIMITS.ROZMIAR_MAX);
    if (updates.ilosc !== undefined) payload.ilosc = clampNumber(updates.ilosc, 0, 10000);
    if (updates.kolor !== undefined) payload.kolor = clampString(updates.kolor, BLUEPRINT_LIMITS.KOLOR_MAX);
    if (updates.marszczenie !== undefined) payload.marszczenie = clampNumber(updates.marszczenie, 0, 20);
  }

  const prodRef = doc(db, 'stores', storeId, 'products', productId);

  // If editing the auto-injected Poszewka na suwak service before it exists in Firestore,
  // check existence first so we invoke setDoc (allow create) cleanly instead of updateDoc
  // failing rules evaluation when existing() is null.
  if (productId === DEFAULT_PILLOWCASE_SERVICE_SEED.id && category === 'opcjeceny') {
    try {
      const existingSnap = await getDoc(prodRef);
      if (!existingSnap.exists()) {
        const createPayload: Record<string, unknown> = {
          storeId,
          category: 'opcjeceny',
          referencja:
            updates.referencja !== undefined
              ? clampString(updates.referencja, BLUEPRINT_LIMITS.REF_MAX)
              : DEFAULT_PILLOWCASE_SERVICE_SEED.referencja,
          nazwa:
            isAdmin && updates.nazwa !== undefined
              ? clampString(updates.nazwa, BLUEPRINT_LIMITS.NAZWA_MAX)
              : DEFAULT_PILLOWCASE_SERVICE_SEED.nazwa,
          cena:
            updates.cena !== undefined
              ? clampNumber(updates.cena, 0, BLUEPRINT_LIMITS.MAX_PRICE)
              : DEFAULT_PILLOWCASE_SERVICE_SEED.cena,
          updatedBy: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(prodRef, createPayload);
        invalidateStoreProductsCache(storeId);
        return;
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `stores/${storeId}/products/${productId}`);
    }
  }

  try {
    await updateDoc(prodRef, payload);
    invalidateStoreProductsCache(storeId);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stores/${storeId}/products/${productId}`);
  }
}

export async function deleteStoreProduct(storeId: string, productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'products', productId));
    invalidateStoreProductsCache(storeId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `stores/${storeId}/products/${productId}`);
  }
}

export async function batchImportCsvProducts(params: {
  storeId: string;
  category: ProductCategory;
  uid: string;
  existingProducts: StoreProduct[];
  parsedItems: ParsedCsvProduct[];
}): Promise<{ inserted: number; updated: number }> {
  const { storeId, category, uid, existingProducts, parsedItems } = params;
  const uniqueItems = deduplicateCsvProducts(parsedItems);
  const existingByRef = new Map<string, StoreProduct>();
  for (const p of existingProducts) {
    if (p.category === category && p.referencja) {
      existingByRef.set(p.referencja.trim().toLowerCase(), p);
    }
  }

  let inserted = 0;
  let updated = 0;
  const CHUNK_SIZE = 400;

  try {
    for (let i = 0; i < uniqueItems.length; i += CHUNK_SIZE) {
      const chunk = uniqueItems.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);

      for (const item of chunk) {
        const refKey = item.referencja.trim().toLowerCase();
        const existing = existingByRef.get(refKey);

        if (existing) {
          const updatePayload: Record<string, unknown> = {
            referencja: item.referencja,
            ean: item.ean,
            opis: item.opis,
            cena: item.cena,
            updatedBy: uid,
            updatedAt: serverTimestamp(),
          };
          if (item.rozmiar !== undefined) updatePayload.rozmiar = item.rozmiar;
          if (item.ilosc !== undefined) updatePayload.ilosc = item.ilosc;
          if (item.kolor !== undefined) updatePayload.kolor = item.kolor;
          if (item.marszczenie !== undefined) updatePayload.marszczenie = item.marszczenie;

          batch.update(doc(db, 'stores', storeId, 'products', existing.id), updatePayload);
          updated++;
        } else {
          const newId = makeSafeDocId(category.slice(0, 4));
          const createPayload: Record<string, unknown> = {
            storeId,
            category,
            referencja: item.referencja,
            ean: item.ean,
            opis: item.opis,
            cena: item.cena,
            updatedBy: uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (item.rozmiar !== undefined) createPayload.rozmiar = item.rozmiar;
          if (item.ilosc !== undefined) createPayload.ilosc = item.ilosc;
          if (item.kolor !== undefined) createPayload.kolor = item.kolor;
          if (item.marszczenie !== undefined) createPayload.marszczenie = item.marszczenie;

          batch.set(doc(db, 'stores', storeId, 'products', newId), createPayload);
          inserted++;
        }
      }

      await batch.commit();
    }
    invalidateStoreProductsCache(storeId);
    return { inserted, updated };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stores/${storeId}/products`);
  }
}

// ============================================================================
// FORMULAS (GLOBAL & STORE OVERRIDES)
// ============================================================================

export async function listGlobalFormulas(isAdmin: boolean): Promise<CalculationFormula[]> {
  try {
    const q = isAdmin
      ? query(collection(db, 'globalFormulas'), limit(200))
      : query(collection(db, 'globalFormulas'), where('active', '==', true), limit(200));
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs.map((d) => ({
      id: d.id,
      scope: 'global' as const,
      ...(d.data() as Omit<CalculationFormula, 'id' | 'scope'>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'globalFormulas');
  }
}

export async function listStoreFormulas(
  storeId: string,
  forceRefresh = false
): Promise<CalculationFormula[]> {
  if (!forceRefresh) {
    const cached = getCachedStoreFormulas(storeId);
    if (cached) return cached;
  }
  try {
    const q = query(
      collection(db, 'stores', storeId, 'formulas'),
      where('storeId', '==', storeId),
      limit(200)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    const items = snap.docs.map((d) => ({
      id: d.id,
      scope: 'store' as const,
      ...(d.data() as Omit<CalculationFormula, 'id' | 'scope'>),
    }));
    setCachedStoreFormulas(storeId, items);
    return items;
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `stores/${storeId}/formulas`);
  }
}

export async function saveGlobalFormulaAdmin(params: {
  id?: string;
  typ: FormulaType;
  styl: FormulaStyle;
  nazwa: string;
  wzor: string;
  active?: boolean;
  uid: string;
}): Promise<CalculationFormula> {
  const nazwa = clampString(params.nazwa, BLUEPRINT_LIMITS.FORMULA_NAME_MAX);
  const wzor = clampString(normalizeFormulaExpression(params.wzor), BLUEPRINT_LIMITS.FORMULA_EXPR_MAX);
  const active = params.active ?? true;

  if (!nazwa || !wzor) {
    throw new Error('Nazwa i treść wzoru są wymagane.');
  }

  try {
    if (params.id) {
      await updateDoc(doc(db, 'globalFormulas', params.id), {
        typ: params.typ,
        styl: params.styl,
        nazwa,
        wzor,
        active,
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      });
      return {
        id: params.id,
        scope: 'global',
        typ: params.typ,
        styl: params.styl,
        nazwa,
        wzor,
        active,
        updatedBy: params.uid,
      };
    }

    const newId = makeSafeDocId('gf');
    await setDoc(doc(db, 'globalFormulas', newId), {
      typ: params.typ,
      styl: params.styl,
      nazwa,
      wzor,
      active,
      updatedBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id: newId,
      scope: 'global',
      typ: params.typ,
      styl: params.styl,
      nazwa,
      wzor,
      active,
      updatedBy: params.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `globalFormulas/${params.id || 'new'}`);
  }
}

export async function deleteGlobalFormulaAdmin(formulaId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'globalFormulas', formulaId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `globalFormulas/${formulaId}`);
  }
}

export async function saveStoreFormula(params: {
  storeId: string;
  id?: string;
  typ: FormulaType;
  styl: FormulaStyle;
  nazwa: string;
  wzor: string;
  uid: string;
}): Promise<CalculationFormula> {
  const { storeId } = params;
  const nazwa = clampString(params.nazwa, BLUEPRINT_LIMITS.FORMULA_NAME_MAX);
  const wzor = clampString(normalizeFormulaExpression(params.wzor), BLUEPRINT_LIMITS.FORMULA_EXPR_MAX);

  if (!nazwa || !wzor) {
    throw new Error('Nazwa i treść wzoru są wymagane.');
  }

  try {
    if (params.id) {
      await updateDoc(doc(db, 'stores', storeId, 'formulas', params.id), {
        typ: params.typ,
        styl: params.styl,
        nazwa,
        wzor,
        updatedBy: params.uid,
        updatedAt: serverTimestamp(),
      });
      invalidateStoreFormulasCache(storeId);
      return {
        id: params.id,
        scope: 'store',
        storeId,
        typ: params.typ,
        styl: params.styl,
        nazwa,
        wzor,
        updatedBy: params.uid,
      };
    }

    const newId = makeSafeDocId('sf');
    await setDoc(doc(db, 'stores', storeId, 'formulas', newId), {
      storeId,
      typ: params.typ,
      styl: params.styl,
      nazwa,
      wzor,
      updatedBy: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    invalidateStoreFormulasCache(storeId);
    return {
      id: newId,
      scope: 'store',
      storeId,
      typ: params.typ,
      styl: params.styl,
      nazwa,
      wzor,
      updatedBy: params.uid,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stores/${storeId}/formulas/${params.id || 'new'}`);
  }
}

export async function deleteStoreFormula(storeId: string, formulaId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'formulas', formulaId));
    invalidateStoreFormulasCache(storeId);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `stores/${storeId}/formulas/${formulaId}`);
  }
}

export async function cloneGlobalFormulasToStore(params: {
  storeId: string;
  globalFormulas: CalculationFormula[];
  existingStoreFormulas: CalculationFormula[];
  uid: string;
}): Promise<number> {
  const { storeId, globalFormulas, existingStoreFormulas, uid } = params;
  const existingKeys = new Set(
    existingStoreFormulas.map((f) => `${f.typ}|${f.styl}|${f.nazwa.toLowerCase()}`)
  );

  const toCreate = globalFormulas.filter(
    (g) => g.active !== false && !existingKeys.has(`${g.typ}|${g.styl}|${g.nazwa.toLowerCase()}`)
  );
  if (toCreate.length === 0) return 0;

  try {
    const batch = writeBatch(db);
    for (const g of toCreate) {
      const id = makeSafeDocId('sf');
      batch.set(doc(db, 'stores', storeId, 'formulas', id), {
        storeId,
        typ: g.typ,
        styl: g.styl,
        nazwa: g.nazwa,
        wzor: g.wzor,
        updatedBy: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    invalidateStoreFormulasCache(storeId);
    return toCreate.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stores/${storeId}/formulas`);
  }
}

// ============================================================================
// SAVED PROJECTS
// ============================================================================

export async function listStoreProjects(storeId: string): Promise<SavedProjectRecord[]> {
  try {
    const q = query(
      collection(db, 'stores', storeId, 'projects'),
      where('storeId', '==', storeId),
      limit(1000)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    if (snap.docs.length >= 1000) {
      console.warn(
        `[Firestore] listStoreProjects(${storeId}) osiągnęło limit 1000 zleceń — rozważ archiwizację starszych projektów.`
      );
    }
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SavedProjectRecord, 'id'>),
      }))
      .sort((a, b) => {
        const ta = extractTimestampMillis(a.createdAt);
        const tb = extractTimestampMillis(b.createdAt);
        return tb - ta;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `stores/${storeId}/projects`);
  }
}

export async function findStoreProjectsByOrderNumber(
  storeId: string,
  orderNumber: string
): Promise<SavedProjectRecord[]> {
  try {
    const q = query(
      collection(db, 'stores', storeId, 'projects'),
      where('storeId', '==', storeId),
      where('orderNumber', '==', orderNumber),
      limit(25)
    );
    const snap = await withTransientRetry(() => getDocs(q));
    return snap.docs
      .map((d) => ({
        id: d.id,
        ...(d.data() as Omit<SavedProjectRecord, 'id'>),
      }))
      .sort((a, b) => extractTimestampMillis(b.createdAt) - extractTimestampMillis(a.createdAt));
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
    // Safe fallback if a composite index for (storeId, orderNumber) is not deployed yet
    if (code === 'failed-precondition' || msg.includes('requires an index')) {
      const all = await listStoreProjects(storeId);
      return all.filter((p) => p.orderNumber === orderNumber);
    }
    handleFirestoreError(err, OperationType.LIST, `stores/${storeId}/projects`);
  }
}

export function extractTimestampMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'object' && ts !== null && 'toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
    return (ts as { toMillis: () => number }).toMillis();
  }
  if (typeof ts === 'object' && ts !== null && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return (ts as { seconds: number }).seconds * 1000;
  }
  return 0;
}

export async function saveProjectToStore(params: {
  storeId: string;
  storeName: string;
  orderNumber: string;
  type: SavedProjectRecord['type'];
  style: SavedProjectRecord['style'];
  formData: Record<string, unknown>;
  lineItems: SavedProjectRecord['lineItems'];
  totalAmount: number;
  uid: string;
  isAdmin?: boolean;
  canModifyExisting?: boolean;
  replaceExistingProjects?: SavedProjectRecord[];
}): Promise<SavedProjectRecord> {
  const {
    storeId,
    storeName,
    orderNumber,
    type,
    style,
    formData,
    lineItems,
    totalAmount,
    uid,
    isAdmin = false,
    canModifyExisting = uid !== 'kiosk',
    replaceExistingProjects = [],
  } = params;
  if (!BLUEPRINT_LIMITS.ORDER_NUMBER_REGEX.test(orderNumber)) {
    throw new Error('Numer zlecenia musi składać się dokładnie z 6 cyfr.');
  }
  if (lineItems.length === 0) {
    throw new Error('Brak pozycji wyceny do zapisania.');
  }

  const projectId = makeChronologicalProjectId(orderNumber);
  const safeItems = lineItems.slice(0, BLUEPRINT_LIMITS.LINE_ITEMS_MAX).map((item) => ({
    referencja: clampString(item.referencja, BLUEPRINT_LIMITS.REF_MAX),
    opis: clampString(item.opis, BLUEPRINT_LIMITS.OPIS_MAX),
    cena: clampNumber(item.cena, 0, BLUEPRINT_LIMITS.MAX_PRICE),
    ilosc: clampString(item.ilosc, 64),
    suma: clampNumber(item.suma, 0, 1000000),
  }));

  // Strip undefined values from formData and ALWAYS preserve critical keys before capping to 40
  const PRIORITY_FORM_KEYS = [
    'tryb',
    'isMultiProjectOrder',
    'projectCount',
    'uwagiKrawcowej',
    'opisKlienta',
    'pickupDate',
    'workflowStatus',
    'customTitle',
    'customDimensions',
    'iloscZamowienia',
    'kierunekSkracania',
    'sketchImageDataUrl',
    'cartProjects',
  ];
  const cleanFormData: Record<string, unknown> = {};
  const addKey = (k: string, v: unknown) => {
    if (v !== undefined && Object.keys(cleanFormData).length < 40) {
      cleanFormData[k] = v;
    }
  };
  for (const k of PRIORITY_FORM_KEYS) {
    if (k in formData) addKey(k, formData[k]);
  }
  for (const [k, v] of Object.entries(formData)) {
    if (!(k in cleanFormData)) addKey(k, v);
  }

  const payload = {
    storeId,
    orderNumber,
    type,
    style,
    storeName: clampString(storeName, BLUEPRINT_LIMITS.STORE_NAZWA_MAX),
    status: 'active' as const,
    formData: cleanFormData,
    lineItems: safeItems,
    totalAmount: clampNumber(totalAmount, 0, 1000000),
    createdBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const newDocRef = doc(db, 'stores', storeId, 'projects', projectId);
  const previousToReplace =
    canModifyExisting && uid !== 'kiosk'
      ? replaceExistingProjects.filter((prev) => prev.id !== projectId)
      : [];

  try {
    // 1. Prefer an atomic writeBatch so replacing an order never leaves duplicate active versions
    if (previousToReplace.length > 0 && previousToReplace.length <= 20) {
      const batch = writeBatch(db);
      batch.set(newDocRef, payload);
      for (const prev of previousToReplace) {
        const prevRef = doc(db, 'stores', storeId, 'projects', prev.id);
        const canDeletePrev =
          isAdmin ||
          ((prev.createdBy === uid || prev.createdBy === 'kiosk') && prev.status !== 'archived');
        if (canDeletePrev) {
          batch.delete(prevRef);
        } else if (prev.status !== 'archived') {
          batch.update(prevRef, {
            status: 'archived',
            updatedAt: serverTimestamp(),
          });
        }
      }
      try {
        await batch.commit();
        return { id: projectId, ...payload };
      } catch {
        // Fallback: save new version safely first if a legacy doc blocked the combined batch
      }
    }

    await setDoc(newDocRef, payload);

    // 2. Best-effort cleanup of replaced previous versions if batch fallback was taken
    if (previousToReplace.length > 0) {
      for (const prev of previousToReplace) {
        try {
          const canDeletePrev =
            isAdmin ||
            ((prev.createdBy === uid || prev.createdBy === 'kiosk') && prev.status !== 'archived');
          if (canDeletePrev) {
            await deleteDoc(doc(db, 'stores', storeId, 'projects', prev.id));
          } else if (prev.status !== 'archived') {
            await updateDoc(doc(db, 'stores', storeId, 'projects', prev.id), {
              status: 'archived',
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Non-fatal: the new version is already safely stored
        }
      }
    }

    return {
      id: projectId,
      ...payload,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `stores/${storeId}/projects/${projectId}`);
  }
}

export async function archiveStoreProject(storeId: string, projectId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'stores', storeId, 'projects', projectId), {
      status: 'archived',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stores/${storeId}/projects/${projectId}`);
  }
}

export async function bulkArchiveStoreProjects(
  storeId: string,
  projectIds: string[]
): Promise<number> {
  if (projectIds.length === 0) return 0;
  const CHUNK_SIZE = 400;
  let archived = 0;
  let lastChunkErr: unknown = null;
  try {
    for (let i = 0; i < projectIds.length; i += CHUNK_SIZE) {
      const chunk = projectIds.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const projectId of chunk) {
        batch.update(doc(db, 'stores', storeId, 'projects', projectId), {
          status: 'archived',
          updatedAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        archived += chunk.length;
      } catch (batchErr) {
        const code = (batchErr as { code?: string })?.code || '';
        // If a single doc was concurrently archived or deleted (violating firestore.rules:400),
        // retry per document so eligible projects still get archived cleanly.
        if (
          code === 'permission-denied' ||
          code === 'not-found' ||
          code === 'failed-precondition'
        ) {
          lastChunkErr = batchErr;
          for (const projectId of chunk) {
            try {
              await updateDoc(doc(db, 'stores', storeId, 'projects', projectId), {
                status: 'archived',
                updatedAt: serverTimestamp(),
              });
              archived += 1;
            } catch {
              // Skip docs that are already archived, deleted, or forbidden
            }
          }
        } else {
          throw batchErr;
        }
      }
    }
    if (archived === 0 && lastChunkErr) {
      throw lastChunkErr;
    }
    return archived;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stores/${storeId}/projects`);
  }
}

export async function updateStoreProjectWorkflowAdmin(params: {
  storeId: string;
  projectId: string;
  currentFormData: Record<string, unknown>;
  workflowStatus: 'nowe' | 'w_szyciu' | 'gotowe' | 'odebrane';
  opisKlienta?: string;
  pickupDate?: string;
}): Promise<Record<string, unknown>> {
  const { storeId, projectId, currentFormData, workflowStatus, opisKlienta, pickupDate } = params;
  const nextFormData: Record<string, unknown> = {
    ...currentFormData,
    workflowStatus,
  };
  if (opisKlienta !== undefined) {
    const clean = clampString(opisKlienta, 60);
    if (clean) nextFormData.opisKlienta = clean;
    else delete nextFormData.opisKlienta;
  }
  if (pickupDate !== undefined) {
    const cleanDate = pickupDate.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) nextFormData.pickupDate = cleanDate;
    else delete nextFormData.pickupDate;
  }
  // Respect Firestore rule cap of 40 top-level formData keys
  const boundedEntries = Object.entries(nextFormData).filter(([, v]) => v !== undefined).slice(0, 40);
  const safeFormData = Object.fromEntries(boundedEntries);

  try {
    await updateDoc(doc(db, 'stores', storeId, 'projects', projectId), {
      formData: safeFormData,
      updatedAt: serverTimestamp(),
    });
    return safeFormData;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `stores/${storeId}/projects/${projectId}`);
  }
}

export async function deleteStoreProject(storeId: string, projectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'projects', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `stores/${storeId}/projects/${projectId}`);
  }
}

// ============================================================================
// PERSISTENT TEMPORARY ADMIN NOTES (PER STORE + FORM)
// ============================================================================

export async function getStoreAdminNote(
  storeId: string,
  noteKey: AdminFormNoteKey
): Promise<AdminFormNoteRecord | null> {
  const path = `stores/${storeId}/adminNotes/${noteKey}`;
  const ref = doc(db, 'stores', storeId, 'adminNotes', noteKey);
  try {
    let snap;
    if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
      try {
        snap = await withTransientRetry(() => getDocFromServer(ref), [400]);
      } catch (serverErr) {
        if (isTransientOfflineError(serverErr)) {
          snap = await getDoc(ref);
        } else {
          throw serverErr;
        }
      }
    } else {
      snap = await getDoc(ref);
    }

    if (!snap.exists()) return null;
    const data = snap.data() as Partial<AdminFormNoteRecord>;
    return {
      storeId,
      noteKey,
      text: typeof data.text === 'string' ? data.text : '',
      updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : 'kiosk',
      createdAt: data.createdAt,
      updatedAt: data.updatedAt,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveStoreAdminNote(params: {
  storeId: string;
  noteKey: AdminFormNoteKey;
  text: string;
  updatedBy: string;
}): Promise<AdminFormNoteRecord> {
  const { storeId, noteKey, updatedBy } = params;
  const cleanText = clampString(params.text, BLUEPRINT_LIMITS.ADMIN_NOTE_MAX);
  if (!cleanText) {
    throw new Error('Wiadomość dla admina nie może być pusta.');
  }
  const path = `stores/${storeId}/adminNotes/${noteKey}`;
  const ref = doc(db, 'stores', storeId, 'adminNotes', noteKey);
  const safeUpdatedBy = BLUEPRINT_LIMITS.ID_REGEX.test(updatedBy) ? updatedBy : 'kiosk';

  try {
    let snap;
    if (typeof navigator !== 'undefined' && navigator.onLine !== false) {
      try {
        snap = await withTransientRetry(() => getDocFromServer(ref), [400]);
      } catch (serverErr) {
        if (isTransientOfflineError(serverErr)) {
          snap = await getDoc(ref);
        } else {
          throw serverErr;
        }
      }
    } else {
      snap = await getDoc(ref);
    }

    if (snap.exists()) {
      await updateDoc(ref, {
        text: cleanText,
        updatedBy: safeUpdatedBy,
        updatedAt: serverTimestamp(),
      });
    } else {
      try {
        await setDoc(ref, {
          storeId,
          noteKey,
          text: cleanText,
          updatedBy: safeUpdatedBy,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (createErr) {
        const code = (createErr as { code?: string })?.code || '';
        const msg = createErr instanceof Error ? createErr.message : String(createErr);
        // If local state was stale and the doc already exists on the server, retry as an update
        if (code === 'permission-denied' || msg.toLowerCase().includes('insufficient permissions')) {
          await updateDoc(ref, {
            text: cleanText,
            updatedBy: safeUpdatedBy,
            updatedAt: serverTimestamp(),
          });
        } else {
          throw createErr;
        }
      }
    }
    return {
      storeId,
      noteKey,
      text: cleanText,
      updatedBy: safeUpdatedBy,
      updatedAt: new Date(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function listStoreAdminNotes(storeId: string): Promise<AdminFormNoteRecord[]> {
  const path = `stores/${storeId}/adminNotes`;
  try {
    const q = query(
      collection(db, 'stores', storeId, 'adminNotes'),
      where('storeId', '==', storeId),
      limit(50)
    );
    const snap = await withTransientRetry(() => getDocs(q), [400]);
    return snap.docs
      .map((d) => {
        const data = d.data() as Partial<AdminFormNoteRecord>;
        return {
          storeId,
          noteKey: (data.noteKey || d.id) as AdminFormNoteKey,
          text: typeof data.text === 'string' ? data.text : '',
          updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : 'kiosk',
          createdAt: data.createdAt,
          updatedAt: data.updatedAt,
        };
      })
      .filter((n) => n.text.trim().length > 0);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteStoreAdminNote(
  storeId: string,
  noteKey: AdminFormNoteKey
): Promise<void> {
  const path = `stores/${storeId}/adminNotes/${noteKey}`;
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'adminNotes', noteKey));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function submitPublicAdminNote(params: {
  storeId: string;
  noteKey: AdminFormNoteKey;
  text: string;
}): Promise<string> {
  const { storeId, noteKey } = params;
  const cleanText = clampString(params.text, BLUEPRINT_LIMITS.PUBLIC_ADMIN_NOTE_MAX);
  if (cleanText.length < BLUEPRINT_LIMITS.PUBLIC_ADMIN_NOTE_MIN) {
    throw new Error(
      `Wiadomość musi mieć co najmniej ${BLUEPRINT_LIMITS.PUBLIC_ADMIN_NOTE_MIN} znaki.`
    );
  }
  const randomPart =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '')
      : `${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  const reportId = `pub_${Date.now().toString(36)}_${randomPart}`.slice(0, 64);
  const path = `stores/${storeId}/publicAdminNotes/${reportId}`;
  try {
    await setDoc(doc(db, 'stores', storeId, 'publicAdminNotes', reportId), {
      storeId,
      noteKey,
      text: cleanText,
      source: 'kiosk',
      createdAt: serverTimestamp(),
    });
    return reportId;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function listStorePublicAdminNotes(storeId: string): Promise<AdminFormNoteRecord[]> {
  const path = `stores/${storeId}/publicAdminNotes`;
  try {
    const q = query(
      collection(db, 'stores', storeId, 'publicAdminNotes'),
      where('storeId', '==', storeId),
      limit(50)
    );
    const snap = await withTransientRetry(() => getDocs(q), [400]);
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          storeId,
          noteKey: (typeof data.noteKey === 'string' ? data.noteKey : 'calculator') as AdminFormNoteKey,
          text: typeof data.text === 'string' ? data.text : '',
          updatedBy: 'kiosk',
          createdAt: data.createdAt,
          updatedAt: data.createdAt,
          reportId: d.id,
          isPublicReport: true,
        };
      })
      .filter((n) => n.text.trim().length > 0);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function deleteStorePublicAdminNote(
  storeId: string,
  reportId: string
): Promise<void> {
  const path = `stores/${storeId}/publicAdminNotes/${reportId}`;
  try {
    await deleteDoc(doc(db, 'stores', storeId, 'publicAdminNotes', reportId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// ============================================================================
// EXPLICIT ADMIN SEEDING, SQL DUMP MIGRATION & CROSS-STORE COPY
// ============================================================================

function buildProductCreatePayload(
  storeId: string,
  uid: string,
  p: Omit<SqlParsedProduct, 'docId'>
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    storeId,
    category: p.category,
    referencja: clampString(p.referencja, BLUEPRINT_LIMITS.REF_MAX),
    cena: clampNumber(p.cena, 0, BLUEPRINT_LIMITS.MAX_PRICE),
    updatedBy: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (p.ean) payload.ean = clampString(p.ean, BLUEPRINT_LIMITS.EAN_MAX);
  if (p.opis) payload.opis = clampString(p.opis, BLUEPRINT_LIMITS.OPIS_MAX);
  if (p.nazwa) payload.nazwa = clampString(p.nazwa, BLUEPRINT_LIMITS.NAZWA_MAX);
  if (p.rozmiar) payload.rozmiar = clampString(p.rozmiar, BLUEPRINT_LIMITS.ROZMIAR_MAX);
  if (p.ilosc !== undefined && Number.isFinite(p.ilosc)) {
    payload.ilosc = clampNumber(p.ilosc, 0, 10000);
  }
  if (p.kolor) payload.kolor = clampString(p.kolor, BLUEPRINT_LIMITS.KOLOR_MAX);
  if (p.marszczenie !== undefined && Number.isFinite(p.marszczenie)) {
    payload.marszczenie = clampNumber(p.marszczenie, 0, 20);
  }
  return payload;
}

function buildProductUpdatePayload(
  uid: string,
  p: Omit<SqlParsedProduct, 'docId'>
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    referencja: clampString(p.referencja, BLUEPRINT_LIMITS.REF_MAX),
    cena: clampNumber(p.cena, 0, BLUEPRINT_LIMITS.MAX_PRICE),
    updatedBy: uid,
    updatedAt: serverTimestamp(),
  };
  if (p.ean !== undefined) payload.ean = clampString(p.ean, BLUEPRINT_LIMITS.EAN_MAX);
  if (p.opis !== undefined) payload.opis = clampString(p.opis, BLUEPRINT_LIMITS.OPIS_MAX);
  if (p.nazwa !== undefined) payload.nazwa = clampString(p.nazwa, BLUEPRINT_LIMITS.NAZWA_MAX);
  if (p.rozmiar !== undefined) payload.rozmiar = clampString(p.rozmiar, BLUEPRINT_LIMITS.ROZMIAR_MAX);
  if (p.ilosc !== undefined && Number.isFinite(p.ilosc)) {
    payload.ilosc = clampNumber(p.ilosc, 0, 10000);
  }
  if (p.kolor !== undefined) payload.kolor = clampString(p.kolor, BLUEPRINT_LIMITS.KOLOR_MAX);
  if (p.marszczenie !== undefined && Number.isFinite(p.marszczenie)) {
    payload.marszczenie = clampNumber(p.marszczenie, 0, 20);
  }
  return payload;
}

export async function seedInitialDatabaseAdmin(adminUid: string): Promise<{
  storesCreated: number;
  formulasCreated: number;
  productsCreated: number;
}> {
  let storesCreated = 0;
  let formulasCreated = 0;
  let productsCreated = 0;

  try {
    const {
      getStoreServicePricesSeed,
      SEED_GLOBAL_FORMULAS,
      SEED_STORE_FORMULA_OVERRIDES,
      SEED_STORE_PRODUCTS,
      SEED_STORES,
    } = await import('../data/seedData');

    // 1. Seed 36 global formulas
    const existingGlobals = await listGlobalFormulas(true);
    const existingGlobalIds = new Set(existingGlobals.map((g) => g.id));
    const formulaBatch = writeBatch(db);
    for (const f of SEED_GLOBAL_FORMULAS) {
      if (!existingGlobalIds.has(f.id)) {
        formulaBatch.set(doc(db, 'globalFormulas', f.id), {
          typ: f.typ,
          styl: f.styl,
          nazwa: f.nazwa,
          wzor: f.wzor,
          active: true,
          updatedBy: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        formulasCreated++;
      }
    }
    if (formulasCreated > 0) {
      await formulaBatch.commit();
    }

    // 2. Seed all 14 real production stores
    const existingStores = await listStores(adminUid, true);
    const existingStoreIds = new Set(existingStores.map((s) => s.id));
    const storeBatch = writeBatch(db);
    for (const s of SEED_STORES) {
      if (!existingStoreIds.has(s.id)) {
        storeBatch.set(doc(db, 'stores', s.id), {
          numer: s.numer,
          nazwa: s.nazwa,
          active: true,
          ownerId: adminUid,
          memberUids: [adminUid],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        storesCreated++;
      }
    }
    if (storesCreated > 0) {
      await storeBatch.commit();
    }

    // 3. Seed authentic per-store service prices (opcjeceny) & store 038 custom formulas
    for (const s of SEED_STORES) {
      const existingProds = await listStoreProducts(s.id, true);
      const existingProdIds = new Set(
        existingProds.filter((p) => p.updatedBy !== 'system').map((p) => p.id)
      );

      const servicePrices = getStoreServicePricesSeed(s.id);
      const sampleCatalog =
        s.id === 'store_038' || s.id === 'store_004'
          ? SEED_STORE_PRODUCTS.filter((p) => p.category !== 'opcjeceny')
          : [];
      const toSeed = [...servicePrices, ...sampleCatalog].filter((p) => !existingProdIds.has(p.id));

      if (toSeed.length > 0) {
        const prodBatch = writeBatch(db);
        for (const p of toSeed) {
          prodBatch.set(
            doc(db, 'stores', s.id, 'products', p.id),
            buildProductCreatePayload(s.id, adminUid, p)
          );
          productsCreated++;
        }
        await prodBatch.commit();
      }

      const customOverrides = SEED_STORE_FORMULA_OVERRIDES[s.id];
      if (customOverrides && customOverrides.length > 0) {
        const existingFormulas = await listStoreFormulas(s.id, true);
        const existingFormulaIds = new Set(existingFormulas.map((f) => f.id));
        const toAddFormulas = customOverrides.filter((f) => !existingFormulaIds.has(f.id));
        if (toAddFormulas.length > 0) {
          const fBatch = writeBatch(db);
          for (const f of toAddFormulas) {
            fBatch.set(doc(db, 'stores', s.id, 'formulas', f.id), {
              storeId: s.id,
              typ: f.typ,
              styl: f.styl,
              nazwa: f.nazwa,
              wzor: f.wzor,
              updatedBy: adminUid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            formulasCreated++;
          }
          await fBatch.commit();
        }
      }
    }

    invalidateAllStoreCaches();
    return { storesCreated, formulasCreated, productsCreated };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedInitialDatabaseAdmin');
  }
}

export async function seedStoreCatalogAdmin(storeId: string, uid: string): Promise<number> {
  try {
    const [{ getStoreServicePricesSeed, SEED_STORE_PRODUCTS }, { SEED_READY_MADE_PRODUCTS }] =
      await Promise.all([import('../data/seedData'), import('../data/readyMadeSeed')]);
    const existing = await listStoreProducts(storeId, true);
    const existingIds = new Set(existing.map((p) => p.id));
    const servicePrices = getStoreServicePricesSeed(storeId);
    const catalog = SEED_STORE_PRODUCTS.filter((p) => p.category !== 'opcjeceny');
    const toSeed = [...servicePrices, ...catalog, ...SEED_READY_MADE_PRODUCTS].filter(
      (p) => !existingIds.has(p.id)
    );
    if (toSeed.length === 0) return 0;

    const CHUNK_SIZE = 350;
    for (let i = 0; i < toSeed.length; i += CHUNK_SIZE) {
      const chunk = toSeed.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const p of chunk) {
        batch.set(
          doc(db, 'stores', storeId, 'products', p.id),
          buildProductCreatePayload(storeId, uid, p)
        );
      }
      await batch.commit();
    }
    invalidateStoreProductsCache(storeId);
    return toSeed.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stores/${storeId}/products`);
  }
}

export async function seedReadyMadeProductsForStore(params: {
  storeId: string;
  uid: string;
  existingProducts: StoreProduct[];
  category?: 'zaslonygotowe' | 'firanygotowe';
}): Promise<{ inserted: number; skippedExisting: number }> {
  const { storeId, uid, existingProducts, category } = params;
  const { SEED_READY_MADE_PRODUCTS } = await import('../data/readyMadeSeed');
  const sourceItems = category
    ? SEED_READY_MADE_PRODUCTS.filter((p) => p.category === category)
    : SEED_READY_MADE_PRODUCTS;

  const existingKeys = new Set<string>();
  const existingIds = new Set<string>();
  for (const p of existingProducts) {
    existingIds.add(p.id);
    if (p.category === 'zaslonygotowe' || p.category === 'firanygotowe') {
      existingKeys.add(`${p.category}|${p.referencja.trim().toLowerCase()}`);
    }
  }

  const toInsert = sourceItems.filter(
    (item) =>
      !existingIds.has(item.id) &&
      !existingKeys.has(`${item.category}|${item.referencja.trim().toLowerCase()}`)
  );

  if (toInsert.length === 0) {
    return { inserted: 0, skippedExisting: sourceItems.length };
  }

  const CHUNK_SIZE = 350;
  try {
    for (let i = 0; i < toInsert.length; i += CHUNK_SIZE) {
      const chunk = toInsert.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const p of chunk) {
        batch.set(
          doc(db, 'stores', storeId, 'products', p.id),
          buildProductCreatePayload(storeId, uid, p)
        );
      }
      await batch.commit();
    }
    invalidateStoreProductsCache(storeId);
    return {
      inserted: toInsert.length,
      skippedExisting: sourceItems.length - toInsert.length,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stores/${storeId}/products`);
  }
}

export interface SqlImportProgress {
  stage: string;
  completedOps: number;
  totalOps: number;
}

export interface SqlImportSummary {
  storesProcessed: number;
  globalFormulasWritten: number;
  storeFormulasWritten: number;
  productsWritten: number;
  skippedExisting: number;
}

export async function importParsedSqlDataAdmin(params: {
  data: SqlMigrationData;
  selectedStoreIds: string[];
  importGlobalFormulas: boolean;
  importStoreFormulas: boolean;
  importProducts: boolean;
  overwriteExisting: boolean;
  adminUid: string;
  onProgress?: (progress: SqlImportProgress) => void;
}): Promise<SqlImportSummary> {
  const {
    data,
    selectedStoreIds,
    importGlobalFormulas,
    importStoreFormulas,
    importProducts,
    overwriteExisting,
    adminUid,
    onProgress,
  } = params;

  const selectedStores = data.stores.filter((s) => selectedStoreIds.includes(s.storeId));
  const totalOps =
    (importGlobalFormulas ? data.globalFormulas.length : 0) +
    selectedStores.length +
    selectedStores.reduce(
      (sum, s) =>
        sum +
        (importProducts ? s.products.length : 0) +
        (importStoreFormulas ? s.formulas.length : 0),
      0
    );

  let completedOps = 0;
  let globalFormulasWritten = 0;
  let storeFormulasWritten = 0;
  let productsWritten = 0;
  let skippedExisting = 0;
  const CHUNK_SIZE = 350;

  const report = (stage: string) => {
    onProgress?.({ stage, completedOps, totalOps: Math.max(1, totalOps) });
  };

  try {
    // 1. Global formulas
    if (importGlobalFormulas && data.globalFormulas.length > 0) {
      report('Import wzorów globalnych...');
      const existingGlobals = await listGlobalFormulas(true);
      const existingGlobalIds = new Set(existingGlobals.map((g) => g.id));

      for (let i = 0; i < data.globalFormulas.length; i += CHUNK_SIZE) {
        const chunk = data.globalFormulas.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        let opsInBatch = 0;

        for (const f of chunk) {
          const exists = existingGlobalIds.has(f.docId);
          const ref = doc(db, 'globalFormulas', f.docId);
          if (!exists) {
            batch.set(ref, {
              typ: f.typ,
              styl: f.styl,
              nazwa: f.nazwa,
              wzor: f.wzor,
              active: true,
              updatedBy: adminUid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            opsInBatch++;
            globalFormulasWritten++;
          } else if (overwriteExisting) {
            batch.update(ref, {
              typ: f.typ,
              styl: f.styl,
              nazwa: f.nazwa,
              wzor: f.wzor,
              active: true,
              updatedBy: adminUid,
              updatedAt: serverTimestamp(),
            });
            opsInBatch++;
            globalFormulasWritten++;
          } else {
            skippedExisting++;
          }
          completedOps++;
        }

        if (opsInBatch > 0) {
          await batch.commit();
        }
        report('Import wzorów globalnych...');
      }
    }

    // 2. Ensure stores exist
    const existingStores = await listStores(adminUid, true);
    const existingStoreIds = new Set(existingStores.map((s) => s.id));

    for (const store of selectedStores) {
      report(`Sklep ${store.numer} ${store.nazwa}: konfiguracja...`);
      const storeRef = doc(db, 'stores', store.storeId);
      if (!existingStoreIds.has(store.storeId)) {
        await setDoc(storeRef, {
          numer: store.numer,
          nazwa: store.nazwa,
          active: true,
          ownerId: adminUid,
          memberUids: [adminUid],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        existingStoreIds.add(store.storeId);
      } else if (overwriteExisting) {
        await updateDoc(storeRef, {
          numer: store.numer,
          nazwa: store.nazwa,
          updatedAt: serverTimestamp(),
        });
      }
      completedOps++;

      // 3. Store formulas
      if (importStoreFormulas && store.formulas.length > 0) {
        report(`Sklep ${store.numer} ${store.nazwa}: wzory obliczeń (${store.formulas.length})...`);
        const existingFormulas = await listStoreFormulas(store.storeId, true);
        const existingFormulaIds = new Set(existingFormulas.map((f) => f.id));

        for (let i = 0; i < store.formulas.length; i += CHUNK_SIZE) {
          const chunk = store.formulas.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          let opsInBatch = 0;

          for (const f of chunk) {
            const exists = existingFormulaIds.has(f.docId);
            const ref = doc(db, 'stores', store.storeId, 'formulas', f.docId);
            if (!exists) {
              batch.set(ref, {
                storeId: store.storeId,
                typ: f.typ,
                styl: f.styl,
                nazwa: f.nazwa,
                wzor: f.wzor,
                updatedBy: adminUid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              opsInBatch++;
              storeFormulasWritten++;
            } else if (overwriteExisting) {
              batch.update(ref, {
                typ: f.typ,
                styl: f.styl,
                nazwa: f.nazwa,
                wzor: f.wzor,
                updatedBy: adminUid,
                updatedAt: serverTimestamp(),
              });
              opsInBatch++;
              storeFormulasWritten++;
            } else {
              skippedExisting++;
            }
            completedOps++;
          }

          if (opsInBatch > 0) {
            await batch.commit();
          }
          report(`Sklep ${store.numer} ${store.nazwa}: wzory obliczeń...`);
        }
        invalidateStoreFormulasCache(store.storeId);
      }

      // 4. Store products + opcjeceny
      if (importProducts && store.products.length > 0) {
        report(`Sklep ${store.numer} ${store.nazwa}: katalog produktów (${store.products.length})...`);
        const existingProds = await listStoreProducts(store.storeId, true);
        const existingProdMap = new Map(existingProds.map((p) => [p.id, p]));

        for (let i = 0; i < store.products.length; i += CHUNK_SIZE) {
          const chunk = store.products.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          let opsInBatch = 0;

          for (const p of chunk) {
            const existing = existingProdMap.get(p.docId);
            const ref = doc(db, 'stores', store.storeId, 'products', p.docId);
            if (!existing) {
              batch.set(ref, buildProductCreatePayload(store.storeId, adminUid, p));
              opsInBatch++;
              productsWritten++;
            } else if (overwriteExisting && existing.category === p.category) {
              batch.update(ref, buildProductUpdatePayload(adminUid, p));
              opsInBatch++;
              productsWritten++;
            } else {
              skippedExisting++;
            }
            completedOps++;
          }

          if (opsInBatch > 0) {
            await batch.commit();
          }
          report(
            `Sklep ${store.numer} ${store.nazwa}: zapisano ${Math.min(
              i + CHUNK_SIZE,
              store.products.length
            )} / ${store.products.length} pozycji...`
          );
        }
        invalidateStoreProductsCache(store.storeId);
      }
    }

    report('Zakończono migrację!');
    return {
      storesProcessed: selectedStores.length,
      globalFormulasWritten,
      storeFormulasWritten,
      productsWritten,
      skippedExisting,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'importParsedSqlDataAdmin');
  }
}

export async function copyStoreDataAdmin(params: {
  sourceStoreId: string;
  targetStoreId: string;
  copyProducts: boolean;
  copyServicePrices: boolean;
  copyFormulas: boolean;
  overwriteExisting: boolean;
  adminUid: string;
  onProgress?: (progress: SqlImportProgress) => void;
}): Promise<{ productsCopied: number; formulasCopied: number; skipped: number }> {
  const {
    sourceStoreId,
    targetStoreId,
    copyProducts,
    copyServicePrices,
    copyFormulas,
    overwriteExisting,
    adminUid,
    onProgress,
  } = params;

  if (sourceStoreId === targetStoreId) {
    throw new Error('Sklep źródłowy i docelowy muszą być różne.');
  }

  let productsCopied = 0;
  let formulasCopied = 0;
  let skipped = 0;
  const CHUNK_SIZE = 350;

  try {
    const [srcProducts, dstProducts, srcFormulas, dstFormulas] = await Promise.all([
      copyProducts || copyServicePrices ? listStoreProducts(sourceStoreId, true) : Promise.resolve([]),
      copyProducts || copyServicePrices ? listStoreProducts(targetStoreId, true) : Promise.resolve([]),
      copyFormulas ? listStoreFormulas(sourceStoreId, true) : Promise.resolve([]),
      copyFormulas ? listStoreFormulas(targetStoreId, true) : Promise.resolve([]),
    ]);

    const filteredProducts = srcProducts.filter((p) => {
      if (p.category === 'opcjeceny') return copyServicePrices;
      return copyProducts;
    });

    const totalOps = Math.max(1, filteredProducts.length + srcFormulas.length);
    let completedOps = 0;

    if (filteredProducts.length > 0) {
      const dstProdMap = new Map(dstProducts.map((p) => [p.id, p]));
      for (let i = 0; i < filteredProducts.length; i += CHUNK_SIZE) {
        const chunk = filteredProducts.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        let ops = 0;

        for (const p of chunk) {
          const existing = dstProdMap.get(p.id);
          const ref = doc(db, 'stores', targetStoreId, 'products', p.id);
          if (!existing) {
            batch.set(ref, buildProductCreatePayload(targetStoreId, adminUid, p));
            ops++;
            productsCopied++;
          } else if (overwriteExisting && existing.category === p.category) {
            batch.update(ref, buildProductUpdatePayload(adminUid, p));
            ops++;
            productsCopied++;
          } else {
            skipped++;
          }
          completedOps++;
        }

        if (ops > 0) await batch.commit();
        onProgress?.({
          stage: `Kopiowanie katalogu (${completedOps} / ${totalOps})...`,
          completedOps,
          totalOps,
        });
      }
    }

    if (copyFormulas && srcFormulas.length > 0) {
      const dstFormulaIds = new Set(dstFormulas.map((f) => f.id));
      for (let i = 0; i < srcFormulas.length; i += CHUNK_SIZE) {
        const chunk = srcFormulas.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        let ops = 0;

        for (const f of chunk) {
          const exists = dstFormulaIds.has(f.id);
          const ref = doc(db, 'stores', targetStoreId, 'formulas', f.id);
          if (!exists) {
            batch.set(ref, {
              storeId: targetStoreId,
              typ: f.typ,
              styl: f.styl,
              nazwa: f.nazwa,
              wzor: f.wzor,
              updatedBy: adminUid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            ops++;
            formulasCopied++;
          } else if (overwriteExisting) {
            batch.update(ref, {
              typ: f.typ,
              styl: f.styl,
              nazwa: f.nazwa,
              wzor: f.wzor,
              updatedBy: adminUid,
              updatedAt: serverTimestamp(),
            });
            ops++;
            formulasCopied++;
          } else {
            skipped++;
          }
          completedOps++;
        }

        if (ops > 0) await batch.commit();
        onProgress?.({
          stage: `Kopiowanie wzorów (${completedOps} / ${totalOps})...`,
          completedOps,
          totalOps,
        });
      }
    }

    invalidateAllStoreCaches(targetStoreId);
    onProgress?.({ stage: 'Kopiowanie zakończone.', completedOps: totalOps, totalOps });
    return { productsCopied, formulasCopied, skipped };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `stores/${targetStoreId}`);
  }
}
