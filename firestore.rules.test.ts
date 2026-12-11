/**
 * Security Rules Test Suite for Aplikacja Krawiecka (Szycie+)
 * Verifies all "Dirty Dozen" adversarial payloads from security_spec.md return PERMISSION_DENIED.
 *
 * Run against Firebase Emulator Suite when testing locally:
 *   firebase emulators:exec --only firestore "npx vitest run firestore.rules.test.ts"
 */
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { doc, getDoc, setDoc, updateDoc, serverTimestamp } from 'firebase/firestore';

export const DIRTY_DOZEN_CASES = [
  '1. Unauthenticated read/write on store products',
  '2. Email spoofing (unverified admin email)',
  '3. Self-assigned admin role on user profile create',
  '4. Privilege escalation on user profile update',
  '5. Shadow / ghost field injection on product create',
  '6. Cross-user PII read on /users/{uid}/private/info',
  '7. Cross-store IDOR write on another store product',
  '8. Store editor renaming opcjeceny.nazwa (admin-only field)',
  '9. Path ID poisoning (>128 chars) & string size overflow',
  '10. Unbounded lineItems array (>30) & invalid orderNumber on SavedProject',
  '11. Client-forged timestamp (createdAt != request.time)',
  '12. Mutating an archived SavedProject as non-admin',
] as const;

export async function runSecurityRulesSuite() {
  const testEnv: RulesTestEnvironment = await initializeTestEnvironment({
    projectId: 'szycie-plus-security-test',
    firestore: {
      rules: readFileSync('./firestore.rules', 'utf8'),
    },
  });

  try {
    // Seed trusted baseline state bypassing rules
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'stores', 'store_038'), {
        numer: '038',
        nazwa: 'MIKOŁÓW',
        active: true,
        ownerId: 'admin_uid',
        memberUids: ['store_editor_uid'],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'stores', 'store_038', 'members', 'store_editor_uid'), {
        uid: 'store_editor_uid',
        role: 'store',
        assignedBy: 'admin_uid',
        createdAt: new Date(),
      });
      await setDoc(doc(db, 'stores', 'store_075'), {
        numer: '075',
        nazwa: 'ANDRYCHÓW',
        active: true,
        ownerId: 'admin_uid',
        memberUids: ['other_store_uid'],
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'stores', 'store_038', 'products', 'opt_szycie'), {
        storeId: 'store_038',
        category: 'opcjeceny',
        referencja: '49316015',
        nazwa: 'SZYCIE PROSTE',
        cena: 8.0,
        updatedBy: 'admin_uid',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'stores', 'store_038', 'projects', 'archived_proj'), {
        storeId: 'store_038',
        orderNumber: '123456',
        type: 'Zasłony',
        style: 'Kółka',
        storeName: '038 - MIKOŁÓW',
        status: 'archived',
        formData: { szerokosc: 200, wysokosc: 250 },
        lineItems: [{ referencja: '45190635', opis: 'Tkanina', cena: 41.99, ilosc: '2.75', suma: 115.47 }],
        totalAmount: 115.47,
        createdBy: 'store_editor_uid',
        createdAt: new Date(),
        updatedAt: new Date(),
      });
      await setDoc(doc(db, 'users', 'victim_uid', 'private', 'info'), {
        uid: 'victim_uid',
        email: 'victim@example.com',
        updatedAt: new Date(),
      });
    });

    const unauthDb = testEnv.unauthenticatedContext().firestore();
    const spoofedAdminDb = testEnv
      .authenticatedContext('evil_uid', { email: 'baluch.arek@gmail.com', email_verified: false })
      .firestore();
    const regularUserDb = testEnv
      .authenticatedContext('regular_uid', { email: 'user@example.com', email_verified: true })
      .firestore();
    const storeEditorDb = testEnv
      .authenticatedContext('store_editor_uid', { email: 'store38@example.com', email_verified: true })
      .firestore();
    const realAdminDb = testEnv
      .authenticatedContext('admin_uid', { email: 'baluch.arek@gmail.com', email_verified: true })
      .firestore();

    // 1. Unauthenticated read/write
    await assertFails(getDoc(doc(unauthDb, 'stores', 'store_038', 'products', 'opt_szycie')));

    // 2. Email spoofing (unverified)
    await assertFails(getDoc(doc(spoofedAdminDb, 'stores', 'store_038')));

    // 3. Self-assigned admin role
    await assertFails(
      setDoc(doc(regularUserDb, 'users', 'regular_uid'), {
        uid: 'regular_uid',
        displayName: 'Attacker',
        role: 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 4. Role escalation on update
    await assertSucceeds(
      setDoc(doc(regularUserDb, 'users', 'regular_uid'), {
        uid: 'regular_uid',
        displayName: 'Regular User',
        role: 'viewer',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    await assertFails(
      updateDoc(doc(regularUserDb, 'users', 'regular_uid'), {
        role: 'admin',
        updatedAt: serverTimestamp(),
      })
    );

    // 5. Shadow field injection
    await assertFails(
      setDoc(doc(storeEditorDb, 'stores', 'store_038', 'products', 'ghost_prod'), {
        storeId: 'store_038',
        category: 'zaslony',
        referencja: '99999999',
        cena: 10,
        updatedBy: 'store_editor_uid',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        isVerified: true,
      })
    );

    // 6. Cross-user PII read
    await assertFails(getDoc(doc(regularUserDb, 'users', 'victim_uid', 'private', 'info')));

    // 7. Cross-store IDOR write
    await assertFails(
      setDoc(doc(storeEditorDb, 'stores', 'store_075', 'products', 'idor_prod'), {
        storeId: 'store_075',
        category: 'zaslony',
        referencja: '88888888',
        cena: 1,
        updatedBy: 'store_editor_uid',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 8. Store editor attempting to rename opcjeceny.nazwa
    await assertFails(
      updateDoc(doc(storeEditorDb, 'stores', 'store_038', 'products', 'opt_szycie'), {
        nazwa: 'HACKED',
        updatedAt: serverTimestamp(),
        updatedBy: 'store_editor_uid',
      })
    );

    // 9. Path ID poisoning (>128 chars)
    await assertFails(
      setDoc(doc(storeEditorDb, 'stores', 'store_038', 'products', 'a'.repeat(150)), {
        storeId: 'store_038',
        category: 'zaslony',
        referencja: '12345678',
        cena: 15,
        updatedBy: 'store_editor_uid',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 10. Unbounded lineItems & invalid orderNumber
    await assertFails(
      setDoc(doc(storeEditorDb, 'stores', 'store_038', 'projects', 'bad_proj'), {
        storeId: 'store_038',
        orderNumber: 'ABC123',
        type: 'Zasłony',
        style: 'Kółka',
        storeName: '038 - MIKOŁÓW',
        status: 'active',
        formData: {},
        lineItems: Array.from({ length: 35 }, () => ({ referencja: '1', opis: 'x', cena: 1, ilosc: '1', suma: 1 })),
        totalAmount: 35,
        createdBy: 'store_editor_uid',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    // 11. Client-forged timestamp
    await assertFails(
      setDoc(doc(storeEditorDb, 'stores', 'store_038', 'projects', 'forged_ts'), {
        storeId: 'store_038',
        orderNumber: '654321',
        type: 'Zasłony',
        style: 'Kółka',
        storeName: '038 - MIKOŁÓW',
        status: 'active',
        formData: {},
        lineItems: [{ referencja: '1', opis: 'x', cena: 1, ilosc: '1', suma: 1 }],
        totalAmount: 1,
        createdBy: 'store_editor_uid',
        createdAt: new Date('2020-01-01T00:00:00Z'),
        updatedAt: new Date('2020-01-01T00:00:00Z'),
      })
    );

    // 12. Mutating archived SavedProject as non-admin
    await assertFails(
      updateDoc(doc(storeEditorDb, 'stores', 'store_038', 'projects', 'archived_proj'), {
        status: 'active',
        updatedAt: serverTimestamp(),
      })
    );

    // Sanity check: real admin can read store
    await assertSucceeds(getDoc(doc(realAdminDb, 'stores', 'store_038')));
  } finally {
    await testEnv.cleanup();
  }
}
