import type { ProductCategory } from '../types/domain';

export interface MinimalServiceSeed {
  id: string;
  category: ProductCategory;
  referencja: string;
  nazwa: string;
  cena: number;
}

export const DEFAULT_PILLOWCASE_SERVICE_SEED: MinimalServiceSeed = {
  id: 'opt_poszewka_suwak',
  category: 'opcjeceny',
  referencja: '49321335',
  nazwa: 'Poszewka na suwak',
  cena: 30.0,
};
