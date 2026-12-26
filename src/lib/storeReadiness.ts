import type { CalculationFormula, ProductCategory, StoreProduct } from '../types/domain';

export interface ReadinessIssue {
  id: string;
  severity: 'critical' | 'warning';
  label: string;
  detail: string;
  category?: ProductCategory;
}

export interface StoreReadinessReport {
  status: 'ready' | 'warning' | 'missing';
  totalProducts: number;
  servicePricesCount: number;
  zeroPriceServicesCount: number;
  missingCategories: ProductCategory[];
  storeFormulasCount: number;
  issues: ReadinessIssue[];
}

const CORE_CATEGORIES: Array<{ category: ProductCategory; label: string }> = [
  { category: 'zaslony', label: 'Zasłony' },
  { category: 'firany', label: 'Firany' },
  { category: 'tasmymarszczace', label: 'Taśmy marszczące' },
  { category: 'kolkadozaslon', label: 'Kółka do zasłon' },
  { category: 'nici', label: 'Nici' },
  { category: 'opcjeceny', label: 'Cennik usług' },
];

export interface StoreReadinessCountsInput {
  totalProducts: number;
  servicePricesCount: number;
  zeroPriceServicesCount: number;
  categoryCounts: Partial<Record<ProductCategory, number>>;
  globalFormulas: CalculationFormula[];
  storeFormulasCount: number;
}

export function evaluateStoreReadinessFromCounts(
  input: StoreReadinessCountsInput
): StoreReadinessReport {
  const {
    totalProducts,
    servicePricesCount,
    zeroPriceServicesCount,
    categoryCounts,
    globalFormulas,
    storeFormulasCount,
  } = input;

  const missingCategories: ProductCategory[] = [];
  const issues: ReadinessIssue[] = [];

  if (servicePricesCount === 0) {
    issues.push({
      id: 'missing_opcjeceny',
      severity: 'critical',
      label: 'Brak cennika usług',
      detail: 'Kategoria „Cennik usług” jest pusta — wyceny szycia i skracania nie policzą robocizny.',
      category: 'opcjeceny',
    });
  } else if (zeroPriceServicesCount > 0) {
    issues.push({
      id: 'zero_price_services',
      severity: 'warning',
      label: `Ceny 0,00 zł w cenniku (${zeroPriceServicesCount})`,
      detail: 'Sprawdź pozycje w zakładce „Cennik usług”, czy nie mają przypadkowo wpisanej ceny 0 zł.',
      category: 'opcjeceny',
    });
  }

  for (const core of CORE_CATEGORIES) {
    if ((categoryCounts[core.category] ?? 0) === 0) {
      missingCategories.push(core.category);
      if (core.category !== 'opcjeceny') {
        issues.push({
          id: `missing_${core.category}`,
          severity: core.category === 'zaslony' || core.category === 'firany' ? 'critical' : 'warning',
          label: `Brak pozycji: ${core.label}`,
          detail: `Uzupełnij lub zaimportuj CSV dla kategorii „${core.label}”.`,
          category: core.category,
        });
      }
    }
  }

  const activeGlobals = globalFormulas.filter((g) => g.active !== false).length;
  if (activeGlobals === 0 && storeFormulasCount === 0) {
    issues.push({
      id: 'missing_formulas',
      severity: 'critical',
      label: 'Brak wzorów obliczeniowych',
      detail: 'Brak aktywnych wzorów globalnych i sklepowych — konfigurator nie wyliczy zużycia materiałów.',
    });
  }

  const hasCritical = issues.some((i) => i.severity === 'critical');
  const status: StoreReadinessReport['status'] = hasCritical
    ? 'missing'
    : issues.length > 0
      ? 'warning'
      : 'ready';

  return {
    status,
    totalProducts,
    servicePricesCount,
    zeroPriceServicesCount,
    missingCategories,
    storeFormulasCount,
    issues,
  };
}

export function evaluateStoreReadiness(
  products: StoreProduct[],
  globalFormulas: CalculationFormula[],
  storeFormulas: CalculationFormula[]
): StoreReadinessReport {
  const categoryCounts: Partial<Record<ProductCategory, number>> = {};
  let zeroPriceServicesCount = 0;

  for (const p of products) {
    categoryCounts[p.category] = (categoryCounts[p.category] ?? 0) + 1;
    if (p.category === 'opcjeceny' && (Number(p.cena) || 0) <= 0) {
      zeroPriceServicesCount += 1;
    }
  }

  return evaluateStoreReadinessFromCounts({
    totalProducts: products.length,
    servicePricesCount: categoryCounts.opcjeceny ?? 0,
    zeroPriceServicesCount,
    categoryCounts,
    globalFormulas,
    storeFormulasCount: storeFormulas.length,
  });
}
