import {
  collection,
  count,
  getAggregateFromServer,
  getCountFromServer,
  query,
  sum,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { getProjectServiceBucket } from '../lib/orderWorkflow';
import {
  evaluateStoreReadiness,
  evaluateStoreReadinessFromCounts,
  type StoreReadinessReport,
} from '../lib/storeReadiness';
import type { CalculationFormula, ProductCategory, StoreRecord } from '../types/domain';
import {
  listStoreFormulas,
  listStoreProducts,
  listStoreProjects,
} from './firestoreService';

export type KpiServiceBucket = 'szycie' | 'skracanie' | 'poszewka' | 'niestandardowa' | 'koszyk';

export interface StoreKpiSummary {
  store: StoreRecord;
  ordersCount: number;
  activeOrdersCount: number;
  totalValue: number;
  openNotesCount: number;
  serviceCounts: Record<KpiServiceBucket, number>;
  readiness: StoreReadinessReport;
}

const CORE_READINESS_CATEGORIES: ProductCategory[] = [
  'zaslony',
  'firany',
  'tasmymarszczace',
  'kolkadozaslon',
  'nici',
  'opcjeceny',
];

function emptyServiceCounts(): Record<KpiServiceBucket, number> {
  return {
    szycie: 0,
    skracanie: 0,
    poszewka: 0,
    niestandardowa: 0,
    koszyk: 0,
  };
}

async function fetchProjectsKpi(storeId: string): Promise<{
  ordersCount: number;
  activeOrdersCount: number;
  totalValue: number;
  serviceCounts: Record<KpiServiceBucket, number>;
}> {
  const projectsRef = collection(db, 'stores', storeId, 'projects');
  // Every query includes storeId equality to satisfy Firestore list rules (`existing().storeId == storeId`).
  try {
    const [totalsSnap, activeSnap, skracanieSnap, poszewkaSnap, customSnap, cartSnap] =
      await Promise.all([
        getAggregateFromServer(query(projectsRef, where('storeId', '==', storeId)), {
          ordersCount: count(),
          totalValue: sum('totalAmount'),
        }),
        getCountFromServer(
          query(projectsRef, where('storeId', '==', storeId), where('status', '==', 'active'))
        ),
        getCountFromServer(
          query(projectsRef, where('storeId', '==', storeId), where('formData.tryb', '==', 'skracanie'))
        ),
        getCountFromServer(
          query(projectsRef, where('storeId', '==', storeId), where('formData.tryb', '==', 'poszewka'))
        ),
        getCountFromServer(
          query(
            projectsRef,
            where('storeId', '==', storeId),
            where('formData.tryb', '==', 'niestandardowa')
          )
        ),
        getCountFromServer(
          query(projectsRef, where('storeId', '==', storeId), where('formData.tryb', '==', 'koszyk'))
        ),
      ]);

    const ordersCount = Number(totalsSnap.data().ordersCount) || 0;
    const totalValue = Number(totalsSnap.data().totalValue) || 0;
    const activeOrdersCount = Number(activeSnap.data().count) || 0;
    const skracanie = Number(skracanieSnap.data().count) || 0;
    const poszewka = Number(poszewkaSnap.data().count) || 0;
    const niestandardowa = Number(customSnap.data().count) || 0;
    const koszyk = Number(cartSnap.data().count) || 0;
    const szycie = Math.max(0, ordersCount - skracanie - poszewka - niestandardowa - koszyk);

    return {
      ordersCount,
      activeOrdersCount,
      totalValue,
      serviceCounts: { szycie, skracanie, poszewka, niestandardowa, koszyk },
    };
  } catch {
    // Graceful fallback if composite indexes for aggregate queries are unavailable on this database.
    const projects = await listStoreProjects(storeId).catch(() => []);
    const serviceCounts = emptyServiceCounts();
    let totalValue = 0;
    let activeOrdersCount = 0;
    for (const p of projects) {
      totalValue += Number(p.totalAmount) || 0;
      if (p.status !== 'archived') activeOrdersCount += 1;
      serviceCounts[getProjectServiceBucket(p)] += 1;
    }
    return {
      ordersCount: projects.length,
      activeOrdersCount,
      totalValue,
      serviceCounts,
    };
  }
}

async function fetchNotesCount(storeId: string): Promise<number> {
  const notesRef = collection(db, 'stores', storeId, 'adminNotes');
  const publicNotesRef = collection(db, 'stores', storeId, 'publicAdminNotes');
  const [notesCount, publicCount] = await Promise.all([
    getCountFromServer(query(notesRef, where('storeId', '==', storeId)))
      .then((s) => Number(s.data().count) || 0)
      .catch(() => 0),
    getCountFromServer(query(publicNotesRef, where('storeId', '==', storeId)))
      .then((s) => Number(s.data().count) || 0)
      .catch(() => 0),
  ]);
  return notesCount + publicCount;
}

async function fetchStoreReadinessQuotaSafe(
  storeId: string,
  globalFormulas: CalculationFormula[]
): Promise<StoreReadinessReport> {
  const productsRef = collection(db, 'stores', storeId, 'products');
  const formulasRef = collection(db, 'stores', storeId, 'formulas');

  try {
    const [totalProductsSnap, formulasCountSnap, zeroPriceSnap, ...categorySnaps] =
      await Promise.all([
        getCountFromServer(query(productsRef, where('storeId', '==', storeId))),
        getCountFromServer(query(formulasRef, where('storeId', '==', storeId))),
        getCountFromServer(
          query(
            productsRef,
            where('storeId', '==', storeId),
            where('category', '==', 'opcjeceny'),
            where('cena', '<=', 0)
          )
        ),
        ...CORE_READINESS_CATEGORIES.map((category) =>
          getCountFromServer(
            query(productsRef, where('storeId', '==', storeId), where('category', '==', category))
          )
        ),
      ]);

    const categoryCounts: Partial<Record<ProductCategory, number>> = {};
    CORE_READINESS_CATEGORIES.forEach((category, idx) => {
      categoryCounts[category] = Number(categorySnaps[idx]?.data().count) || 0;
    });

    return evaluateStoreReadinessFromCounts({
      totalProducts: Number(totalProductsSnap.data().count) || 0,
      servicePricesCount: categoryCounts.opcjeceny ?? 0,
      zeroPriceServicesCount: Number(zeroPriceSnap.data().count) || 0,
      categoryCounts,
      globalFormulas,
      storeFormulasCount: Number(formulasCountSnap.data().count) || 0,
    });
  } catch {
    const [products, storeFormulas] = await Promise.all([
      listStoreProducts(storeId).catch(() => []),
      listStoreFormulas(storeId).catch(() => []),
    ]);
    return evaluateStoreReadiness(products, globalFormulas, storeFormulas);
  }
}

/**
 * Computes KPI summary for a single store using server-side count/sum aggregations
 * (minimizing Firestore read units compared to downloading entire subcollections).
 */
export async function fetchStoreKpiSummary(
  store: StoreRecord,
  globalFormulas: CalculationFormula[]
): Promise<StoreKpiSummary> {
  const [projectsKpi, openNotesCount, readiness] = await Promise.all([
    fetchProjectsKpi(store.id),
    fetchNotesCount(store.id),
    fetchStoreReadinessQuotaSafe(store.id, globalFormulas),
  ]);

  return {
    store,
    ordersCount: projectsKpi.ordersCount,
    activeOrdersCount: projectsKpi.activeOrdersCount,
    totalValue: projectsKpi.totalValue,
    openNotesCount,
    serviceCounts: projectsKpi.serviceCounts,
    readiness,
  };
}
