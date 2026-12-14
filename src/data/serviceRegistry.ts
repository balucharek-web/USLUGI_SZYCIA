import type { CalculatorMode } from '../types/domain';

export type TailoringServiceId = 'szycie_zaslon' | 'skracanie_gotowca';

export type ServiceGroupId = 'okienne';

export interface ServiceGroupMeta {
  id: ServiceGroupId;
  label: string;
}

export interface TailoringServiceDefinition {
  id: TailoringServiceId;
  group: ServiceGroupId;
  label: string;
  shortLabel: string;
  subtitle: string;
  description: string;
  highlights: string[];
  icon: 'ruler' | 'scissors';
  calculatorMode: CalculatorMode;
}

export const SERVICE_GROUPS: ServiceGroupMeta[] = [
  {
    id: 'okienne',
    label: 'Dekoracje okienne',
  },
];

/**
 * Central registry of active tailoring services.
 * Adding future calculators (e.g. poszewki, wszywanie zamka, obrusy) only requires
 * registering a new entry here and routing its workspace view.
 */
export const TAILORING_SERVICES: TailoringServiceDefinition[] = [
  {
    id: 'szycie_zaslon',
    group: 'okienne',
    label: 'Szycie na wymiar',
    shortLabel: 'Szycie na wymiar',
    subtitle: 'Zasłony i firany z tkanin',
    description:
      'Kalkulacja szycia zasłon i firan z tkanin metrażowych wraz z doborem zawieszenia, taśm, kółek, nici oraz rysunkiem technicznym.',
    highlights: ['Kółka, żabki, szelki, taśma, tunel', 'Wycena tkaniny i dodatków', 'Wizualizacja i druk A4 / PDF'],
    icon: 'ruler',
    calculatorMode: 'szycie',
  },
  {
    id: 'skracanie_gotowca',
    group: 'okienne',
    label: 'Skracanie gotowca',
    shortLabel: 'Skracanie gotowca',
    subtitle: 'Od dołu lub od góry',
    description:
      'Wycena skracania gotowych firan i zasłon z katalogu sklepu — samo skracanie od dołu lub skracanie od góry z nowym zawieszeniem.',
    highlights: ['Wybór gotowca po referencji', 'Automatyczny próg cennika wg szerokości', 'Wizualizacja linii cięcia'],
    icon: 'scissors',
    calculatorMode: 'skracanie',
  },
];

export function getTailoringService(id: TailoringServiceId): TailoringServiceDefinition {
  return TAILORING_SERVICES.find((s) => s.id === id) ?? TAILORING_SERVICES[0];
}

export function serviceIdFromMode(mode?: CalculatorMode | null): TailoringServiceId {
  return mode === 'skracanie' ? 'skracanie_gotowca' : 'szycie_zaslon';
}
