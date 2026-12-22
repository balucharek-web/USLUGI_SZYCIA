import { SafeMathParser } from './safeMathParser';
import {
  getEffectiveEyeletHeightCm,
  parseReadyMadeDimensions,
  resolveShorteningTier,
  roundToEvenRings,
  usesBottomHemField,
} from './tailorChecks';
import {
  normalizeStyleToFormula,
  normalizeTypeToFormula,
  type CalculationFormula,
  type CalculatorFormState,
  type CurtainStyle,
  type CurtainType,
  type QuoteLineItem,
  type StoreProduct,
} from '../types/domain';

export interface QuoteCalculationOutput {
  items: QuoteLineItem[];
  totalAmount: number;
  formulaResults: Record<string, number>;
  warnings: string[];
}

function findServiceOption(
  products: StoreProduct[],
  targetName: string
): StoreProduct | undefined {
  const norm = targetName.trim().toLowerCase();
  return products.find(
    (p) =>
      p.category === 'opcjeceny' &&
      (p.nazwa?.trim().toLowerCase() === norm ||
        p.opis?.trim().toLowerCase() === norm)
  );
}

export function getEffectiveFormulas(
  type: CurtainType,
  style: CurtainStyle,
  globalFormulas: CalculationFormula[],
  storeFormulas: CalculationFormula[]
): Map<string, CalculationFormula> {
  const fType = normalizeTypeToFormula(type);
  const fStyle = normalizeStyleToFormula(style);

  const map = new Map<string, CalculationFormula>();

  for (const g of globalFormulas) {
    if (g.active !== false && g.typ === fType && g.styl === fStyle) {
      map.set(g.nazwa, normalizeLegacyFormula(g));
    }
  }
  // Store overrides take precedence over global formulas
  for (const s of storeFormulas) {
    if (s.typ === fType && s.styl === fStyle) {
      map.set(s.nazwa, normalizeLegacyFormula(s));
    }
  }
  return map;
}

const LEGACY_MIKOLOW_FLAT_TAPE_FIXES: Record<string, { legacy: string; fixed: string }> = {
  sf_zaslony_tasma_szycie_proste: {
    legacy: '(((wysokosc + rozmiar_tasma + (obszycie * 2)) * 2) + (szerokosc * marszczenie_tasma)) / cm_na_metr',
    fixed: '(((wysokosc + rozmiar_tasma + (obszycie * 2)) * 2) + (szerokosc + 10)) / cm_na_metr',
  },
  sf_zaslony_tasma_tasma_marszczaca: {
    legacy: '((szerokosc * marszczenie_tasma) + 10) / cm_na_metr',
    fixed: '(szerokosc + 10) / cm_na_metr',
  },
  sf_zaslony_tasma_wszycie_tasmy: {
    legacy: '((szerokosc * marszczenie_tasma) * 2) / cm_na_metr',
    fixed: '((szerokosc + 10) * 2) / cm_na_metr',
  },
};

const LEGACY_FIRANY_KOLKA_FLAT_FIXES: Record<string, { legacy: string; fixed: string }> = {
  ilosc_tkaniny: {
    legacy: '((szerokosc * 2) + 10) / cm_na_metr',
    fixed: '(szerokosc + 10) / cm_na_metr',
  },
  tasma_marszczaca: {
    legacy: '((szerokosc * 2) + 10) / cm_na_metr',
    fixed: '(szerokosc + 10) / cm_na_metr',
  },
  ilosc_kolek: {
    legacy: '((szerokosc * 2) / cm_na_metr) * kolka_na_metr',
    fixed: '(szerokosc / cm_na_metr) * kolka_na_metr',
  },
  ilosc_paczek_kolek: {
    legacy: '(((szerokosc * 2) / cm_na_metr) * kolka_na_metr) / ilosc_w_paczce',
    fixed: '((szerokosc / cm_na_metr) * kolka_na_metr) / ilosc_w_paczce',
  },
  szycie_proste: {
    legacy: '((wysokosc + 15) * 2) / cm_na_metr',
    fixed: '(((wysokosc + 15 + (2 * obszycie)) * 2) + (czy_obszycie * (szerokosc + 10))) / cm_na_metr',
  },
};

const LEGACY_FIRANY_ZABKI_FLAT_FIXES: Record<string, { legacy: string; fixed: string }> = {
  ilosc_tkaniny: {
    legacy: '((szerokosc * 2) + 10) / cm_na_metr',
    fixed: '(szerokosc + 10) / cm_na_metr',
  },
  szycie_proste: {
    legacy: '(((wysokosc + (2 * obszycieGora)) * 2) + (szerokosc * 2) + 10) / cm_na_metr',
    fixed: '(((wysokosc + (2 * obszycieGora) + (2 * obszycie)) * 2) + ((1 + czy_obszycie) * (szerokosc + 10))) / cm_na_metr',
  },
};

const LEGACY_FIRANY_SZELKI_FLAT_FIXES: Record<string, { legacyList: string[]; fixed: string }> = {
  ilosc_tkaniny: {
    legacyList: ['((wysokosc - (typ * wysokosc_szelki)) + ((2 * wysokosc_szelki) + 5)) / cm_na_metr'],
    fixed: '(szerokosc + 10) / cm_na_metr',
  },
  szycie_proste: {
    legacyList: [
      '((wysokosc * 2) + ((szerokosc + 10) * 2)) / cm_na_metr',
      '((wysokosc * 2) + ((szerokosc + 10) * 3)) / cm_na_metr',
    ],
    fixed: '((((wysokosc - (typ * wysokosc_szelki)) + (2 * obszycie)) * 2) + (czy_obszycie * (szerokosc + 10))) / cm_na_metr',
  },
};

const LEGACY_FIRANY_TASMA_FLAT_FIXES: Record<string, Array<{ legacy: string; fixed: string }>> = {
  ilosc_tkaniny: [
    {
      legacy: '((szerokosc * marszczenie_tasma) + 10) / cm_na_metr',
      fixed: '(szerokosc + 10) / cm_na_metr',
    },
  ],
  tasma_marszczaca: [
    {
      legacy: '((szerokosc * marszczenie_tasma) + 10) / cm_na_metr',
      fixed: '(szerokosc + 10) / cm_na_metr',
    },
  ],
  wszycie_tasmy: [
    {
      legacy: '(((szerokosc * marszczenie_tasma) + 10) * 2) / cm_na_metr',
      fixed: '((szerokosc + 10) * 2) / cm_na_metr',
    },
    {
      legacy: '(szerokosc * 2) / cm_na_metr',
      fixed: '((szerokosc + 10) * 2) / cm_na_metr',
    },
  ],
  szycie_proste: [
    {
      legacy: '((wysokosc + (rozmiar_tasma * 2)) * 2) / cm_na_metr',
      fixed: '(((wysokosc + (rozmiar_tasma * 2) + (2 * obszycie)) * 2) + (czy_obszycie * (szerokosc + 10))) / cm_na_metr',
    },
    {
      legacy: '((wysokosc + rozmiar_tasma) * 2) / cm_na_metr',
      fixed: '(((wysokosc + rozmiar_tasma + (2 * obszycie)) * 2) + (czy_obszycie * (szerokosc + 10))) / cm_na_metr',
    },
  ],
};

const LEGACY_FIRANY_TUNEL_FLAT_FIXES: Record<string, { legacy: string; fixed: string }> = {
  szycie_proste: {
    legacy: '(((wysokosc + (wysokosc_tunelu * 2)) * 2) + (szerokosc + 10)) / cm_na_metr',
    fixed: '(((wysokosc + (wysokosc_tunelu * 2) + (2 * obszycie)) * 2) + ((1 + czy_obszycie) * (szerokosc + 10))) / cm_na_metr',
  },
};

function normalizeLegacyFormula(formula: CalculationFormula): CalculationFormula {
  const tapeFix = LEGACY_MIKOLOW_FLAT_TAPE_FIXES[formula.id];
  if (tapeFix) {
    const compact = formula.wzor.replace(/\s+/g, '');
    if (compact === tapeFix.legacy.replace(/\s+/g, '')) {
      return { ...formula, wzor: tapeFix.fixed };
    }
  }
  if (formula.typ === 'firany' && formula.styl === 'kółka') {
    const firanyFix = LEGACY_FIRANY_KOLKA_FLAT_FIXES[formula.nazwa];
    if (firanyFix) {
      const compact = formula.wzor.replace(/\s+/g, '');
      if (compact === firanyFix.legacy.replace(/\s+/g, '')) {
        return { ...formula, wzor: firanyFix.fixed };
      }
    }
  }
  if (formula.typ === 'firany' && formula.styl === 'zabki') {
    const zabkiFix = LEGACY_FIRANY_ZABKI_FLAT_FIXES[formula.nazwa];
    if (zabkiFix) {
      const compact = formula.wzor.replace(/\s+/g, '');
      if (compact === zabkiFix.legacy.replace(/\s+/g, '')) {
        return { ...formula, wzor: zabkiFix.fixed };
      }
    }
  }
  if (formula.typ === 'firany' && formula.styl === 'szelki') {
    const szelkiFix = LEGACY_FIRANY_SZELKI_FLAT_FIXES[formula.nazwa];
    if (szelkiFix) {
      const compact = formula.wzor.replace(/\s+/g, '');
      if (szelkiFix.legacyList.some((l) => compact === l.replace(/\s+/g, ''))) {
        return { ...formula, wzor: szelkiFix.fixed };
      }
    }
  }
  if (formula.typ === 'firany' && formula.styl === 'taśma') {
    const tasmaFixes = LEGACY_FIRANY_TASMA_FLAT_FIXES[formula.nazwa];
    if (tasmaFixes) {
      const compact = formula.wzor.replace(/\s+/g, '');
      const matched = tasmaFixes.find((f) => compact === f.legacy.replace(/\s+/g, ''));
      if (matched) {
        return { ...formula, wzor: matched.fixed };
      }
    }
  }
  if (formula.typ === 'firany' && formula.styl === 'tunel') {
    const tunelFix = LEGACY_FIRANY_TUNEL_FLAT_FIXES[formula.nazwa];
    if (tunelFix) {
      const compact = formula.wzor.replace(/\s+/g, '');
      if (compact === tunelFix.legacy.replace(/\s+/g, '')) {
        return { ...formula, wzor: tunelFix.fixed };
      }
    }
  }
  return formula;
}

/**
 * Returns the migrated flat-width / czy_obszycie formula string when `formula`
 * still holds a recognized legacy expression, or `null` when already up to date.
 */
export function getLegacyFormulaMigration(formula: CalculationFormula): string | null {
  const normalized = normalizeLegacyFormula(formula);
  if (normalized.wzor !== formula.wzor) {
    return normalized.wzor;
  }
  return null;
}

export function calculateSewingQuote(params: {
  type: CurtainType;
  style: CurtainStyle;
  form: CalculatorFormState;
  products: StoreProduct[];
  globalFormulas: CalculationFormula[];
  storeFormulas: CalculationFormula[];
}): QuoteCalculationOutput {
  const { type, style, form, products, globalFormulas, storeFormulas } = params;
  const warnings: string[] = [];

  const qtyOrder = Math.max(1, Math.round(Number(form.iloscZamowienia) || 1));
  const szerokosc = Number(form.szerokosc) || 0;
  const rawWysokosc = Number(form.wysokosc) || 0;
  const wysokosc = getEffectiveEyeletHeightCm(style, rawWysokosc, form.pomiarKolka);
  const obszycie = usesBottomHemField(type, style, form.tryb) ? Number(form.obszycie) || 0 : 0;
  const obszycieGora = Number(form.obszycieGora) || 0;
  const szerokoscSzelki = Number(form.szerokoscSzelki) || 0;
  const wysokoscSzelki = Number(form.wysokoscSzelki) || 0;
  const wysokoscTunelu = Number(form.wysokoscTunelu) || 0;
  const typZawieszenia = form.zawieszenie === 'gora' ? 1 : 0;

  const packSize = Math.max(1, Number(form.selectedKolka?.ilosc) || 8);
  const cenaKolka = Number(form.selectedKolka?.cena) || 0;
  const rozmiarTasma =
    style === 'Taśma'
      ? parseFloat(String(form.selectedTasmaMarszczaca?.rozmiar ?? '5').replace(',', '.')) || 5
      : parseFloat(String(form.selectedTasmaKolka?.rozmiar ?? '10').replace(',', '.')) || 10;
  const marszczenieTasma = Number(form.selectedTasmaMarszczaca?.marszczenie) || 2;

  const vars: Record<string, number> = {
    szerokosc,
    wysokosc,
    obszycie,
    obszycieGora,
    szerokosc_szelki: szerokoscSzelki,
    wysokosc_szelki: wysokoscSzelki,
    wysokosc_tunelu: wysokoscTunelu,
    typ: typZawieszenia,
    czy_obszycie: obszycie > 0 ? 1 : 0,
    cm_na_metr: 100,
    kolka_na_metr: 6,
    ilosc_w_paczce: packSize,
    ilosc: packSize,
    cenaKolka,
    rozmiar_tasma: rozmiarTasma,
    marszczenie_tasma: marszczenieTasma,
    IloscKolek: 0,
  };

  const isShortening = form.tryb === 'skracanie';
  const isShorteningBottom = isShortening && form.kierunekSkracania !== 'gora';

  const effectiveMap = getEffectiveFormulas(type, style, globalFormulas, storeFormulas);
  const formulaResults: Record<string, number> = {};

  if (!isShorteningBottom) {
    // Evaluate ilosc_kolek first if present so dependent formulas (koszt_kolek) have IloscKolek
    const orderedEntries = Array.from(effectiveMap.entries()).sort(([a], [b]) => {
      if (a === 'ilosc_kolek') return -1;
      if (b === 'ilosc_kolek') return 1;
      return a.localeCompare(b);
    });

    for (const [name, formula] of orderedEntries) {
      try {
        const parser = new SafeMathParser(vars);
        const val = parser.evaluate(formula.wzor);
        const nonNeg = Math.max(0, val);
        if (name === 'ilosc_kolek') {
          const evenRings = roundToEvenRings(nonNeg);
          formulaResults[name] = evenRings;
          vars.IloscKolek = evenRings;
        } else if (name === 'ilosc_szelek') {
          formulaResults[name] = roundToEvenRings(nonNeg);
        } else {
          formulaResults[name] = nonNeg;
        }
      } catch (err) {
        warnings.push(
          `Wzór „${name}” zgłosił błąd: ${err instanceof Error ? err.message : String(err)}`
        );
        formulaResults[name] = 0;
      }
    }
  }

  const items: QuoteLineItem[] = [];

  if (isShortening) {
    // Optional ready-made curtain product selected from catalog (firanygotowe / zaslonygotowe)
    if (form.selectedReadyMade) {
      const readyMadePrice = Number(form.selectedReadyMade.cena) || 0;
      items.push({
        id: 'row_gotowiec',
        rowType: 'gotowiec',
        referencja: form.selectedReadyMade.referencja,
        opis:
          form.selectedReadyMade.opis ||
          (type === 'Firany' ? 'Firana gotowa' : 'Zasłona gotowa'),
        cenaJednostkowa: readyMadePrice,
        ilosc: qtyOrder,
        jednostka: 'szt',
        editableQty: true,
        suma: roundCurrency(readyMadePrice * qtyOrder),
      });

      const dims = parseReadyMadeDimensions(form.selectedReadyMade);
      if (dims.heightCm && wysokosc > dims.heightCm) {
        warnings.push(
          `Wysokość docelowa (${wysokosc} cm) przekracza oryginalną wysokość wybranego gotowca (${dims.heightCm} cm).`
        );
      }
    }

    // Ready-made shortening: flat tier from opcjeceny by width (no szycie proste)
    const tier = resolveShorteningTier(szerokosc, products);
    items.push({
      id: 'row_skracanie',
      rowType: 'skracanie',
      referencja: tier.referencja,
      opis: tier.nazwa,
      cenaJednostkowa: tier.cena,
      ilosc: qtyOrder,
      jednostka: 'szt',
      editableQty: true,
      suma: roundCurrency(tier.cena * qtyOrder),
    });

    if (tier.exceedsMaxTier) {
      warnings.push(
        `Szerokość gotowca (${szerokosc} cm) przekracza próg 300 cm — zastosowano stawkę dla progu 300 cm (w razie potrzeby zmień ilość lub cenę w kosztorysie).`
      );
    }
  } else {
    // 1. Tkanina
    const fabricMetersPerPiece = formulaResults.ilosc_tkaniny ?? 0;
    const fabricTotalQty = Number((fabricMetersPerPiece * qtyOrder).toFixed(2));
    const fabricPrice = Number(form.selectedFabric?.cena) || 0;
    items.push({
      id: 'row_tkanina',
      rowType: 'tkanina',
      referencja: form.selectedFabric?.referencja || '—',
      opis: form.selectedFabric?.opis || (type === 'Firany' ? 'Firana (wybierz z katalogu)' : 'Tkanina zasłonowa'),
      cenaJednostkowa: fabricPrice,
      ilosc: fabricTotalQty,
      jednostka: 'mb',
      editableQty: true,
      suma: roundCurrency(fabricPrice * fabricTotalQty),
    });

    // 2. Szycie proste
    const szycieOpt = findServiceOption(products, 'SZYCIE PROSTE');
    const szycieQty = Number(((formulaResults.szycie_proste ?? 0) * qtyOrder).toFixed(2));
    const szyciePrice = Number(szycieOpt?.cena) || 8.0;
    items.push({
      id: 'row_szycie',
      rowType: 'szycie',
      referencja: szycieOpt?.referencja || '49316015',
      opis: 'SZYCIE PROSTE',
      cenaJednostkowa: szyciePrice,
      ilosc: szycieQty,
      jednostka: 'mb',
      editableQty: true,
      suma: roundCurrency(szyciePrice * szycieQty),
    });

    // Warn when hem fields are left empty/zero for Zasłony na żabkach
    if (type === 'Zasłony' && style === 'Żabki') {
      const missingBottomHem = obszycie <= 0;
      const missingTopHem = obszycieGora <= 0;
      if (missingBottomHem && missingTopHem) {
        warnings.push(
          'Nie podano obszycia dolnego ani górnego — przyjęto 0 cm. Jeśli mają być podwinięcia, uzupełnij oba pola i przelicz wycenę.'
        );
      } else if (missingBottomHem) {
        warnings.push(
          'Nie podano obszycia dolnego — przyjęto 0 cm. Jeśli dół ma być podwinięty, uzupełnij to pole i przelicz wycenę.'
        );
      } else if (missingTopHem) {
        warnings.push(
          'Nie podano obszycia górnego — przyjęto 0 cm. Jeśli góra ma być podwinięta, uzupełnij to pole i przelicz wycenę.'
        );
      }
    }

    // Warn when bottom hem or gathering tape is missing for Zasłony na taśmie
    if (type === 'Zasłony' && style === 'Taśma') {
      if (obszycie <= 0) {
        warnings.push(
          'Nie podano obszycia dolnego — przyjęto 0 cm. Jeśli dół ma być podwinięty, uzupełnij to pole i przelicz wycenę.'
        );
      }
      if (!form.selectedTasmaMarszczaca) {
        warnings.push(
          'Nie wybrano taśmy marszczącej — koszt samej taśmy nie został doliczony. Wybierz taśmę z listy i przelicz wycenę.'
        );
      }
    }

    // Warn when bottom hem or tunnel height is left empty/zero for Zasłony na tunelu
    if (type === 'Zasłony' && style === 'Tunel') {
      const missingBottomHem = obszycie <= 0;
      const missingTunnelHeight = wysokoscTunelu <= 0;
      if (missingBottomHem && missingTunnelHeight) {
        warnings.push(
          'Nie podano obszycia dolnego ani wysokości tunelu — przyjęto 0 cm. Uzupełnij oba pola i przelicz wycenę.'
        );
      } else if (missingBottomHem) {
        warnings.push(
          'Nie podano obszycia dolnego — przyjęto 0 cm. Jeśli dół ma być podwinięty, uzupełnij to pole i przelicz wycenę.'
        );
      } else if (missingTunnelHeight) {
        warnings.push(
          'Nie podano wysokości tunelu — przyjęto 0 cm. Uzupełnij to pole i przelicz wycenę.'
        );
      }
    }
  }

  // 3. Wszycie taśmy (only for Kółka & Taśma — skipped for bottom-only shortening)
  if (!isShorteningBottom && (style === 'Kółka' || style === 'Taśma')) {
    const wszycieOpt = findServiceOption(products, 'WSZYCIE TASMY');
    const wszycieQty = Number(((formulaResults.wszycie_tasmy ?? 0) * qtyOrder).toFixed(2));
    const wszyciePrice = Number(wszycieOpt?.cena) || 6.5;
    items.push({
      id: 'row_wszycie_tasmy',
      rowType: 'wszycie_tasmy',
      referencja: wszycieOpt?.referencja || '49316099',
      opis: 'WSZYCIE TAŚMY',
      cenaJednostkowa: wszyciePrice,
      ilosc: wszycieQty,
      jednostka: 'mb',
      editableQty: true,
      suma: roundCurrency(wszyciePrice * wszycieQty),
    });
  }

  // 4. Taśma marszcząca (Taśma style — skipped for bottom-only shortening)
  if (!isShorteningBottom && style === 'Taśma' && form.selectedTasmaMarszczaca) {
    const tasmaQty = Number(((formulaResults.tasma_marszczaca ?? 0) * qtyOrder).toFixed(2));
    const tasmaPrice = Number(form.selectedTasmaMarszczaca.cena) || 0;
    items.push({
      id: 'row_tasma_marszczaca',
      rowType: 'tasma',
      referencja: form.selectedTasmaMarszczaca.referencja,
      opis: form.selectedTasmaMarszczaca.opis || 'Taśma marszcząca',
      cenaJednostkowa: tasmaPrice,
      ilosc: tasmaQty,
      jednostka: 'mb',
      editableQty: true,
      suma: roundCurrency(tasmaPrice * tasmaQty),
    });
  }

  // 5. Taśma do kółek + Kółka + Wbijanie kółek (Kółka style — skipped for bottom-only shortening)
  if (!isShorteningBottom && style === 'Kółka') {
    if (form.selectedTasmaKolka) {
      const tasmaQty = Number(((formulaResults.tasma_marszczaca ?? 0) * qtyOrder).toFixed(2));
      const tasmaPrice = Number(form.selectedTasmaKolka.cena) || 0;
      items.push({
        id: 'row_tasma_kolka',
        rowType: 'tasma',
        referencja: form.selectedTasmaKolka.referencja,
        opis: form.selectedTasmaKolka.opis || 'Taśma usztywniająca do kółek',
        cenaJednostkowa: tasmaPrice,
        ilosc: tasmaQty,
        jednostka: 'mb',
        editableQty: true,
        suma: roundCurrency(tasmaPrice * tasmaQty),
      });
    }

    const ringsPerPiece = roundToEvenRings(formulaResults.ilosc_kolek ?? 0);
    const totalRings = ringsPerPiece * qtyOrder;
    const packsPerPiece = ringsPerPiece > 0 ? Math.ceil(ringsPerPiece / packSize) : 0;
    formulaResults.ilosc_kolek = ringsPerPiece;
    formulaResults.ilosc_paczek_kolek = packsPerPiece;
    const totalPacks = packsPerPiece * qtyOrder;

    if (form.selectedKolka) {
      items.push({
        id: 'row_kolka',
        rowType: 'kolka',
        referencja: form.selectedKolka.referencja,
        opis: form.selectedKolka.opis || `Kółka do zasłon (${form.selectedKolka.kolor || ''})`,
        cenaJednostkowa: cenaKolka,
        ilosc: totalRings,
        jednostka: 'szt',
        opakowania: totalPacks,
        packSize,
        editableQty: false,
        suma: roundCurrency(cenaKolka * totalPacks),
      });
    }

    const wbijanieOpt = findServiceOption(products, 'WBIJANIE KÓŁEK');
    const wbijaniePrice = Number(wbijanieOpt?.cena) || 10.0;
    items.push({
      id: 'row_wbijanie_kolek',
      rowType: 'wbijanie_kolek',
      referencja: wbijanieOpt?.referencja || '49321216',
      opis: 'WBIJANIE KÓŁEK',
      cenaJednostkowa: wbijaniePrice,
      ilosc: totalRings,
      jednostka: 'szt',
      editableQty: false,
      suma: roundCurrency(wbijaniePrice * totalRings),
    });
  }

  // 6. Szycie szelek (Szelki style — skipped for bottom-only shortening)
  if (!isShorteningBottom && style === 'Szelki') {
    const szelkiOpt = findServiceOption(products, 'SZYCIE SZELEK');
    const szelkiPerPiece = roundToEvenRings(formulaResults.ilosc_szelek ?? 0);
    formulaResults.ilosc_szelek = szelkiPerPiece;
    const totalSzelki = szelkiPerPiece * qtyOrder;
    const szelkiPrice = Number(szelkiOpt?.cena) || 10.0;
    items.push({
      id: 'row_szelki',
      rowType: 'szelki',
      referencja: szelkiOpt?.referencja || '49321216',
      opis: 'SZYCIE SZELEK',
      cenaJednostkowa: szelkiPrice,
      ilosc: totalSzelki,
      jednostka: 'szt',
      editableQty: true,
      suma: roundCurrency(szelkiPrice * totalSzelki),
    });
  }

  // 7. Optional threads (Nici)
  form.selectedNici.forEach((thread, idx) => {
    const qty = Math.max(1, Math.round(thread.qty || 1));
    items.push({
      id: `row_nici_${idx}_${thread.referencja}`,
      rowType: 'nici',
      referencja: thread.referencja,
      opis: thread.opis || `Nici (${thread.kolor || ''})`,
      cenaJednostkowa: Number(thread.cena) || 0,
      ilosc: qty,
      jednostka: 'szt',
      editableQty: true,
      suma: roundCurrency((Number(thread.cena) || 0) * qty),
    });
  });

  const totalAmount = roundCurrency(items.reduce((acc, item) => acc + item.suma, 0));
  return { items, totalAmount, formulaResults, warnings };
}

export function recalculateLineItem(
  item: QuoteLineItem,
  nextPrice: number,
  nextQty: number
): QuoteLineItem {
  const safePrice = Number.isFinite(nextPrice) && nextPrice >= 0 ? nextPrice : 0;
  const safeQty = Number.isFinite(nextQty) && nextQty >= 0 ? nextQty : 0;
  const multiplier =
    item.rowType === 'kolka' && item.opakowania !== undefined
      ? item.opakowania
      : safeQty;
  return {
    ...item,
    cenaJednostkowa: safePrice,
    ilosc: item.editableQty ? safeQty : item.ilosc,
    suma: roundCurrency(safePrice * multiplier),
  };
}

export function formatLineItemQuantity(item: QuoteLineItem): string {
  if (item.rowType === 'kolka' && item.opakowania !== undefined) {
    return `${item.ilosc} szt (${item.opakowania} opak.)`;
  }
  if (item.jednostka === 'mb') {
    return `${item.ilosc.toFixed(2)} mb`;
  }
  return `${item.ilosc} ${item.jednostka}`;
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatPln(value: number): string {
  return `${value.toFixed(2).replace('.', ',')} zł`;
}

export function odmianaSztuka(n: number): string {
  const abs = Math.abs(Math.round(n));
  if (abs === 1) return 'sztuka';
  const mod100 = abs % 100;
  const mod10 = abs % 10;
  if (mod10 >= 2 && mod10 <= 4 && !(mod100 >= 12 && mod100 <= 14)) {
    return 'sztuki';
  }
  return 'sztuk';
}
