import type { FormulaStyle, FormulaType, ProductCategory } from '../types/domain';

export interface SeedStore {
  id: string;
  numer: string;
  nazwa: string;
}

export interface SeedGlobalFormula {
  id: string;
  typ: FormulaType;
  styl: FormulaStyle;
  nazwa: string;
  wzor: string;
}

export interface SeedProduct {
  id: string;
  category: ProductCategory;
  referencja: string;
  ean?: string;
  opis?: string;
  nazwa?: string;
  cena: number;
  rozmiar?: string;
  ilosc?: number;
  kolor?: string;
  marszczenie?: number;
}

// All 14 production stores extracted from 127_0_0_1.sql (excluding ADM and TESTOWY accounts)
export const SEED_STORES: SeedStore[] = [
  { id: 'store_004', numer: '004', nazwa: 'SOSNOWIEC' },
  { id: 'store_009', numer: '009', nazwa: 'BIELSKO-BIAŁA' },
  { id: 'store_016', numer: '016', nazwa: 'ŻORY' },
  { id: 'store_018', numer: '018', nazwa: 'ŁÓDŹ' },
  { id: 'store_024', numer: '024', nazwa: 'CZĘSTOCHOWA' },
  { id: 'store_034', numer: '034', nazwa: 'KATOWICE' },
  { id: 'store_038', numer: '038', nazwa: 'MIKOŁÓW' },
  { id: 'store_039', numer: '039', nazwa: 'ŁÓDŹ 2' },
  { id: 'store_048', numer: '048', nazwa: 'CIESZYN' },
  { id: 'store_054', numer: '054', nazwa: 'BEŁCHATÓW' },
  { id: 'store_063', numer: '063', nazwa: 'SIERADZ' },
  { id: 'store_064', numer: '064', nazwa: 'KATOWICE BAILDON' },
  { id: 'store_075', numer: '075', nazwa: 'ANDRYCHÓW' },
  { id: 'store_077', numer: '077', nazwa: 'ŁÓDŹ BAŁUTY' },
];

export const DEFAULT_PILLOWCASE_SERVICE_SEED: SeedProduct = {
  id: 'opt_poszewka_suwak',
  category: 'opcjeceny',
  referencja: '49321335',
  nazwa: 'Poszewka na suwak',
  cena: 30.0,
};

// Authentic per-store service price lists (opcjeceny) from 127_0_0_1.sql + store catalog
const DEFAULT_SERVICE_PRICES: SeedProduct[] = [
  { id: 'opt_szycie_proste', category: 'opcjeceny', referencja: '49316015', nazwa: 'SZYCIE PROSTE', cena: 8.0 },
  { id: 'opt_wbijanie_kolek', category: 'opcjeceny', referencja: '49321216', nazwa: 'WBIJANIE KÓŁEK', cena: 10.0 },
  { id: 'opt_wszycie_tasmy', category: 'opcjeceny', referencja: '49316099', nazwa: 'WSZYCIE TASMY', cena: 6.5 },
  { id: 'opt_szycie_szelek', category: 'opcjeceny', referencja: '49321216', nazwa: 'SZYCIE SZELEK', cena: 10.0 },
  { id: 'opt_skracanie150', category: 'opcjeceny', referencja: '49321132', nazwa: 'Skracanie do 150 cm', cena: 25.0 },
  { id: 'opt_skrac200', category: 'opcjeceny', referencja: '49994047', nazwa: 'Skracanie do 200 cm', cena: 30.0 },
  { id: 'opt_skrac300', category: 'opcjeceny', referencja: '49321181', nazwa: 'Skracanie do 300 cm', cena: 35.0 },
  DEFAULT_PILLOWCASE_SERVICE_SEED,
];

const TIER2_SERVICE_PRICES: SeedProduct[] = [
  { id: 'opt_szycie_proste', category: 'opcjeceny', referencja: '49316015', nazwa: 'SZYCIE PROSTE', cena: 8.0 },
  { id: 'opt_wbijanie_kolek', category: 'opcjeceny', referencja: '49321216', nazwa: 'WBIJANIE KÓŁEK', cena: 20.0 },
  { id: 'opt_wszycie_tasmy', category: 'opcjeceny', referencja: '49316099', nazwa: 'WSZYCIE TASMY', cena: 5.0 },
  { id: 'opt_szycie_szelek', category: 'opcjeceny', referencja: '49321216', nazwa: 'SZYCIE SZELEK', cena: 20.0 },
  { id: 'opt_skracanie150', category: 'opcjeceny', referencja: '49321132', nazwa: 'Skracanie do 150 cm', cena: 25.0 },
  { id: 'opt_skrac200', category: 'opcjeceny', referencja: '49994047', nazwa: 'Skracanie do 200 cm', cena: 30.0 },
  { id: 'opt_skrac300', category: 'opcjeceny', referencja: '49321181', nazwa: 'Skracanie do 300 cm', cena: 35.0 },
  DEFAULT_PILLOWCASE_SERVICE_SEED,
];

export function getStoreServicePricesSeed(storeId: string): SeedProduct[] {
  if (
    storeId === 'store_004' ||
    storeId === 'store_009' ||
    storeId === 'store_024' ||
    storeId === 'store_075'
  ) {
    return TIER2_SERVICE_PRICES;
  }
  if (storeId === 'store_038') {
    return [
      { id: 'opt_szycie_proste', category: 'opcjeceny', referencja: '49316015', nazwa: 'SZYCIE PROSTE', cena: 8.0 },
      { id: 'opt_wbijanie_kolek', category: 'opcjeceny', referencja: '49321216', nazwa: 'WBIJANIE KÓŁEK', cena: 10.0 },
      { id: 'opt_wszycie_tasmy', category: 'opcjeceny', referencja: '49316099', nazwa: 'WSZYCIE TASMY', cena: 6.5 },
      { id: 'opt_szycie_szelek', category: 'opcjeceny', referencja: '49321216', nazwa: 'SZYCIE SZELEK', cena: 8.0 },
      { id: 'opt_skracanie150', category: 'opcjeceny', referencja: '49321132', nazwa: 'Skracanie do 150 cm', cena: 25.0 },
      { id: 'opt_skrac200', category: 'opcjeceny', referencja: '49994047', nazwa: 'Skracanie do 200 cm', cena: 30.0 },
      { id: 'opt_skrac300', category: 'opcjeceny', referencja: '49321181', nazwa: 'Skracanie do 300 cm', cena: 35.0 },
      DEFAULT_PILLOWCASE_SERVICE_SEED,
    ];
  }
  if (storeId === 'store_034') {
    return [
      { id: 'opt_szycie_ekspresowe', category: 'opcjeceny', referencja: '49321391', nazwa: 'Szycie ekspresowe', cena: 16.0 },
      { id: 'opt_szycie_proste', category: 'opcjeceny', referencja: '49316015', nazwa: 'SZYCIE PROSTE', cena: 8.0 },
      { id: 'opt_wbijanie_kolek', category: 'opcjeceny', referencja: '49321216', nazwa: 'WBIJANIE KÓŁEK', cena: 10.0 },
      { id: 'opt_wszycie_tasmy', category: 'opcjeceny', referencja: '49316099', nazwa: 'WSZYCIE TASMY', cena: 8.0 },
      { id: 'opt_szycie_szelek', category: 'opcjeceny', referencja: '49321216', nazwa: 'SZYCIE SZELEK', cena: 10.0 },
      { id: 'opt_skracanie150', category: 'opcjeceny', referencja: '49321132', nazwa: 'Skracanie do 150 cm', cena: 25.0 },
      { id: 'opt_skrac200', category: 'opcjeceny', referencja: '49994047', nazwa: 'Skracanie do 200 cm', cena: 30.0 },
      { id: 'opt_skrac300', category: 'opcjeceny', referencja: '49321181', nazwa: 'Skracanie do 300 cm', cena: 35.0 },
      DEFAULT_PILLOWCASE_SERVICE_SEED,
    ];
  }
  return DEFAULT_SERVICE_PRICES;
}

// Store 038 MIKOŁÓW custom formula overrides from 127_0_0_1.sql
export const SEED_STORE_FORMULA_OVERRIDES: Record<string, SeedGlobalFormula[]> = {
  store_038: [
    { id: 'sf_firany_szelki_szycie_proste', typ: 'firany', styl: 'szelki', nazwa: 'szycie_proste', wzor: '((((wysokosc - (typ * wysokosc_szelki)) + (2 * obszycie)) * 2) + (czy_obszycie * (szerokosc + 10))) / cm_na_metr' },
    { id: 'sf_firany_tasma_szycie_proste', typ: 'firany', styl: 'taśma', nazwa: 'szycie_proste', wzor: '(((wysokosc + rozmiar_tasma + (2 * obszycie)) * 2) + (czy_obszycie * (szerokosc + 10))) / cm_na_metr' },
    { id: 'sf_firany_tasma_wszycie_tasmy', typ: 'firany', styl: 'taśma', nazwa: 'wszycie_tasmy', wzor: '((szerokosc + 10) * 2) / cm_na_metr' },
    { id: 'sf_zaslony_tasma_ilosc_tkaniny', typ: 'zasłony', styl: 'taśma', nazwa: 'ilosc_tkaniny', wzor: '(wysokosc + (obszycie * 2) + rozmiar_tasma) / cm_na_metr' },
    { id: 'sf_zaslony_tasma_szycie_proste', typ: 'zasłony', styl: 'taśma', nazwa: 'szycie_proste', wzor: '(((wysokosc + rozmiar_tasma + (obszycie * 2)) * 2) + (szerokosc + 10)) / cm_na_metr' },
    { id: 'sf_zaslony_tasma_tasma_marszczaca', typ: 'zasłony', styl: 'taśma', nazwa: 'tasma_marszczaca', wzor: '(szerokosc + 10) / cm_na_metr' },
    { id: 'sf_zaslony_tasma_wszycie_tasmy', typ: 'zasłony', styl: 'taśma', nazwa: 'wszycie_tasmy', wzor: '((szerokosc + 10) * 2) / cm_na_metr' },
  ],
};

// All 36 authentic global calculation formulas migrated cleanly from 127_0_0_1.sql
export const SEED_GLOBAL_FORMULAS: SeedGlobalFormula[] = [
  { id: 'gf_zaslony_kolka_szycie_proste', typ: 'zasłony', styl: 'kółka', nazwa: 'szycie_proste', wzor: '((wysokosc + (2 * obszycie)) * 2 + (szerokosc + 10)) / cm_na_metr' },
  { id: 'gf_zaslony_kolka_tasma_marszczaca', typ: 'zasłony', styl: 'kółka', nazwa: 'tasma_marszczaca', wzor: '(szerokosc + 10) / cm_na_metr' },
  { id: 'gf_zaslony_kolka_koszt_kolek', typ: 'zasłony', styl: 'kółka', nazwa: 'koszt_kolek', wzor: 'IloscKolek * cenaKolka' },
  { id: 'gf_zaslony_kolka_ilosc_tkaniny', typ: 'zasłony', styl: 'kółka', nazwa: 'ilosc_tkaniny', wzor: '((wysokosc + 15) + (2 * obszycie)) / cm_na_metr' },
  { id: 'gf_zaslony_kolka_wszycie_tasmy', typ: 'zasłony', styl: 'kółka', nazwa: 'wszycie_tasmy', wzor: '((szerokosc + 10) * 2) / cm_na_metr' },
  { id: 'gf_zaslony_kolka_ilosc_kolek', typ: 'zasłony', styl: 'kółka', nazwa: 'ilosc_kolek', wzor: '(szerokosc / cm_na_metr) * kolka_na_metr' },
  { id: 'gf_zaslony_kolka_ilosc_paczek_kolek', typ: 'zasłony', styl: 'kółka', nazwa: 'ilosc_paczek_kolek', wzor: '((szerokosc / cm_na_metr) * kolka_na_metr) / ilosc_w_paczce' },

  { id: 'gf_zaslony_tasma_ilosc_tkaniny', typ: 'zasłony', styl: 'taśma', nazwa: 'ilosc_tkaniny', wzor: '(wysokosc + ((2 * rozmiar_tasma) + (2 * obszycie))) / cm_na_metr' },
  { id: 'gf_zaslony_tasma_tasma_marszczaca', typ: 'zasłony', styl: 'taśma', nazwa: 'tasma_marszczaca', wzor: '(szerokosc + 10) / cm_na_metr' },
  { id: 'gf_zaslony_tasma_wszycie_tasmy', typ: 'zasłony', styl: 'taśma', nazwa: 'wszycie_tasmy', wzor: '((szerokosc + 10) * 2) / cm_na_metr' },
  { id: 'gf_zaslony_tasma_szycie_proste', typ: 'zasłony', styl: 'taśma', nazwa: 'szycie_proste', wzor: '(((wysokosc + (rozmiar_tasma * 2) + (obszycie * 2)) * 2) + (szerokosc + 10)) / cm_na_metr' },

  { id: 'gf_zaslony_szelki_ilosc_szelek', typ: 'zasłony', styl: 'szelki', nazwa: 'ilosc_szelek', wzor: '(szerokosc / cm_na_metr) * kolka_na_metr' },
  { id: 'gf_zaslony_szelki_szycie_proste', typ: 'zasłony', styl: 'szelki', nazwa: 'szycie_proste', wzor: '((((wysokosc - (typ * wysokosc_szelki)) + (obszycie * 2)) * 2) + (szerokosc + 10)) / cm_na_metr' },
  { id: 'gf_zaslony_szelki_ilosc_tkaniny', typ: 'zasłony', styl: 'szelki', nazwa: 'ilosc_tkaniny', wzor: '((wysokosc - (typ * wysokosc_szelki)) + (2 * obszycie) + ((2 * wysokosc_szelki) + 5)) / cm_na_metr' },

  { id: 'gf_zaslony_zabki_ilosc_tkaniny', typ: 'zasłony', styl: 'zabki', nazwa: 'ilosc_tkaniny', wzor: '(wysokosc + (2 * obszycieGora) + (obszycie * 2)) / cm_na_metr' },
  { id: 'gf_zaslony_zabki_szycie_proste', typ: 'zasłony', styl: 'zabki', nazwa: 'szycie_proste', wzor: '(((wysokosc + (2 * obszycieGora) + (2 * obszycie)) * 2) + ((szerokosc + 10) * 2)) / cm_na_metr' },

  { id: 'gf_zaslony_tunel_szycie_proste', typ: 'zasłony', styl: 'tunel', nazwa: 'szycie_proste', wzor: '(((wysokosc + (wysokosc_tunelu * 2) + (obszycie * 2)) * 2) + ((szerokosc + 10) * 2)) / cm_na_metr' },
  { id: 'gf_zaslony_tunel_ilosc_tkaniny', typ: 'zasłony', styl: 'tunel', nazwa: 'ilosc_tkaniny', wzor: '(wysokosc + (obszycie * 2) + (wysokosc_tunelu * 2)) / cm_na_metr' },

  { id: 'gf_firany_kolka_ilosc_tkaniny', typ: 'firany', styl: 'kółka', nazwa: 'ilosc_tkaniny', wzor: '(szerokosc + 10) / cm_na_metr' },
  { id: 'gf_firany_kolka_tasma_marszczaca', typ: 'firany', styl: 'kółka', nazwa: 'tasma_marszczaca', wzor: '(szerokosc + 10) / cm_na_metr' },
  { id: 'gf_firany_kolka_ilosc_kolek', typ: 'firany', styl: 'kółka', nazwa: 'ilosc_kolek', wzor: '(szerokosc / cm_na_metr) * kolka_na_metr' },
  { id: 'gf_firany_kolka_ilosc_paczek_kolek', typ: 'firany', styl: 'kółka', nazwa: 'ilosc_paczek_kolek', wzor: '((szerokosc / cm_na_metr) * kolka_na_metr) / ilosc_w_paczce' },
  { id: 'gf_firany_kolka_koszt_kolek', typ: 'firany', styl: 'kółka', nazwa: 'koszt_kolek', wzor: 'IloscKolek * cenaKolka' },
  { id: 'gf_firany_kolka_wszycie_tasmy', typ: 'firany', styl: 'kółka', nazwa: 'wszycie_tasmy', wzor: '((szerokosc + 10) * 2) / cm_na_metr' },
  { id: 'gf_firany_kolka_szycie_proste', typ: 'firany', styl: 'kółka', nazwa: 'szycie_proste', wzor: '(((wysokosc + 15 + (2 * obszycie)) * 2) + (czy_obszycie * (szerokosc + 10))) / cm_na_metr' },

  { id: 'gf_firany_zabki_szycie_proste', typ: 'firany', styl: 'zabki', nazwa: 'szycie_proste', wzor: '(((wysokosc + (2 * obszycieGora) + (2 * obszycie)) * 2) + ((1 + czy_obszycie) * (szerokosc + 10))) / cm_na_metr' },
  { id: 'gf_firany_zabki_ilosc_tkaniny', typ: 'firany', styl: 'zabki', nazwa: 'ilosc_tkaniny', wzor: '(szerokosc + 10) / cm_na_metr' },

  { id: 'gf_firany_tunel_ilosc_tkaniny', typ: 'firany', styl: 'tunel', nazwa: 'ilosc_tkaniny', wzor: '(szerokosc + 10) / cm_na_metr' },
  { id: 'gf_firany_tunel_szycie_proste', typ: 'firany', styl: 'tunel', nazwa: 'szycie_proste', wzor: '(((wysokosc + (wysokosc_tunelu * 2) + (2 * obszycie)) * 2) + ((1 + czy_obszycie) * (szerokosc + 10))) / cm_na_metr' },

  { id: 'gf_firany_szelki_ilosc_tkaniny', typ: 'firany', styl: 'szelki', nazwa: 'ilosc_tkaniny', wzor: '(szerokosc + 10) / cm_na_metr' },
  { id: 'gf_firany_szelki_szycie_proste', typ: 'firany', styl: 'szelki', nazwa: 'szycie_proste', wzor: '((((wysokosc - (typ * wysokosc_szelki)) + (2 * obszycie)) * 2) + (czy_obszycie * (szerokosc + 10))) / cm_na_metr' },
  { id: 'gf_firany_szelki_ilosc_szelek', typ: 'firany', styl: 'szelki', nazwa: 'ilosc_szelek', wzor: '(szerokosc / cm_na_metr) * kolka_na_metr' },

  { id: 'gf_firany_tasma_ilosc_tkaniny', typ: 'firany', styl: 'taśma', nazwa: 'ilosc_tkaniny', wzor: '(szerokosc + 10) / cm_na_metr' },
  { id: 'gf_firany_tasma_tasma_marszczaca', typ: 'firany', styl: 'taśma', nazwa: 'tasma_marszczaca', wzor: '(szerokosc + 10) / cm_na_metr' },
  { id: 'gf_firany_tasma_wszycie_tasmy', typ: 'firany', styl: 'taśma', nazwa: 'wszycie_tasmy', wzor: '((szerokosc + 10) * 2) / cm_na_metr' },
  { id: 'gf_firany_tasma_szycie_proste', typ: 'firany', styl: 'taśma', nazwa: 'szycie_proste', wzor: '(((wysokosc + (rozmiar_tasma * 2) + (2 * obszycie)) * 2) + (czy_obszycie * (szerokosc + 10))) / cm_na_metr' },
];

// Starter sample products (for quick initialization without uploading full SQL dump)
export const SEED_STORE_PRODUCTS: SeedProduct[] = [
  ...DEFAULT_SERVICE_PRICES,

  // Zasłony
  { id: 'zas_45190635', category: 'zaslony', referencja: '45190635', ean: '9016021750337', opis: 'E TK/MB 138CM SK CROCO CZARNY', cena: 41.99, rozmiar: '138' },
  { id: 'zas_45190642', category: 'zaslony', referencja: '45190642', ean: '9016021750405', opis: 'E TK/MB 138CM SK CROCO C.BRĄZ D-19043-2', cena: 41.99, rozmiar: '138' },
  { id: 'zas_45190656', category: 'zaslony', referencja: '45190656', ean: '9016021750573', opis: 'E TK/MB 138CM SK CROCO BEŻ D-20141-1 KAM', cena: 41.99, rozmiar: '138' },
  { id: 'zas_45190684', category: 'zaslony', referencja: '45190684', ean: '9016021750641', opis: 'E TK/MB 138CM SK KUBA CZARNY D-27592 KAM', cena: 41.99, rozmiar: '138' },
  { id: 'zas_45190705', category: 'zaslony', referencja: '45190705', ean: '9016021750719', opis: 'E TK/MB 138CM SK KUBA BIAŁY D-27591 KAM', cena: 41.99, rozmiar: '138' },

  // Firany
  { id: 'fir_42979580', category: 'firany', referencja: '42979580', ean: '5908262430915', opis: 'FIR/MB 150CM DIANA BIAŁY UNI', cena: 14.5, rozmiar: '150' },
  { id: 'fir_43187305', category: 'firany', referencja: '43187305', ean: '0659431873051', opis: 'FIR/MB 320CM IDALIA TW-01 BIAŁY 100PL KAM', cena: 29.9, rozmiar: '320' },
  { id: 'fir_43314873', category: 'firany', referencja: '43314873', ean: '5906363378792', opis: 'FIR/MB 150CM TIUL GŁADKI BIAŁY 32770 HAF', cena: 12.79, rozmiar: '150' },
  { id: 'fir_44139543', category: 'firany', referencja: '44139543', ean: '5908262445049', opis: 'FIR/MB 300CM DIANA BIAŁY UNI', cena: 25.5, rozmiar: '300' },
  { id: 'fir_44139550', category: 'firany', referencja: '44139550', ean: '5908262445094', opis: 'FIR/MB 300CM DIANA ECRU UNI', cena: 21.5, rozmiar: '300' },

  // Kółka do zasłon
  { id: 'kol_42758905', category: 'kolkadozaslon', referencja: '42758905', ean: '5903137419804', opis: '8 KÓŁEK DO ZASŁON 35MM MOSIĄDZ MAT', cena: 24.99, ilosc: 8, kolor: 'MOSIĄDZ MAT' },
  { id: 'kol_42758912', category: 'kolkadozaslon', referencja: '42758912', ean: '5903137419798', opis: '8 KÓŁEK DO ZASŁON 35MM CHROM MAT', cena: 24.99, ilosc: 8, kolor: 'CHROM MAT' },
  { id: 'kol_42758926', category: 'kolkadozaslon', referencja: '42758926', ean: '5903137419811', opis: '8 KÓŁEK DO ZASŁON 35MM CHROM', cena: 24.99, ilosc: 8, kolor: 'CHROM' },
  { id: 'kol_44232104', category: 'kolkadozaslon', referencja: '44232104', ean: '5903137413352', opis: '8 KÓŁEK DO ZASŁON GRAFIT', cena: 13.88, ilosc: 8, kolor: 'GRAFIT' },

  // Taśmy do kółek
  { id: 'tk_43029126', category: 'tasmykolka', referencja: '43029126', ean: '5905674265340', opis: 'TAŚ/MB USZTYW DO MOCOWANIA KÓŁEK KLEJ 10CM', cena: 14.19, rozmiar: '10' },
  { id: 'tk_45376695', category: 'tasmykolka', referencja: '45376695', ean: '5908241691894', opis: 'TAŚ/MB USZTYW DO MOCOWANIA KÓŁEK 10CM', cena: 6.19, rozmiar: '10' },

  // Taśmy marszczące
  { id: 'tm_90166320', category: 'tasmymarszczace', referencja: '90166320', ean: '5908241692143', opis: 'TAŚ/MB MARSZCZ OŁÓWEK 7,5CM TRANSP 1:2', cena: 13.19, rozmiar: '7.5', marszczenie: 2 },
  { id: 'tm_90166319', category: 'tasmymarszczace', referencja: '90166319', ean: '5905674265883', opis: 'TAŚ/MB MARSZCZ 2 ZAKŁADKA 5CM TRANSP 1:2', cena: 4.29, rozmiar: '5', marszczenie: 2 },
  { id: 'tm_90166318', category: 'tasmymarszczace', referencja: '90166318', ean: '5908241692266', opis: 'TAŚ/MB MARSZCZ SMOK 5CM TRANSP 1:2,5', cena: 4.29, rozmiar: '5', marszczenie: 2.5 },
  { id: 'tm_90121241', category: 'tasmymarszczace', referencja: '90121241', ean: '5908241692051', opis: 'TAŚ/MB MARSZCZ SMOK 5CM TRANSP 1:2', cena: 3.19, rozmiar: '5', marszczenie: 2 },

  // Nici
  { id: 'nic_42200592', category: 'nici', referencja: '42200592', ean: '5902557000011', opis: 'NICI ARIADNA 200M 700 BIAŁY UNI', cena: 5.29, kolor: 'BIAŁY' },
  { id: 'nic_42201264', category: 'nici', referencja: '42201264', ean: '5902557000028', opis: 'NICI ARIADNA 200M 808 ECRU UNI', cena: 5.29, kolor: 'ECRU' },
  { id: 'nic_42201215', category: 'nici', referencja: '42201215', ean: '5902557000035', opis: 'NICI ARIADNA 200M MIX', cena: 5.29, kolor: 'MIX' },
];
