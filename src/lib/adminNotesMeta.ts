import type { AdminFormNoteKey } from '../types/domain';

export interface AdminNoteMeta {
  label: string;
  serviceTab: 'szycie_zaslon' | 'skracanie_gotowca' | 'poszewka_na_suwak' | 'usluga_niestandardowa';
  shortGroup: string;
  mode?: 'szycie' | 'skracanie';
  type?: 'Firany' | 'Zasłony';
  style?: 'Kółka' | 'Żabki' | 'Szelki' | 'Taśma' | 'Tunel';
}

const STYLE_LABELS: Record<'kolka' | 'zabki' | 'szelki' | 'tasma' | 'tunel', 'Kółka' | 'Żabki' | 'Szelki' | 'Taśma' | 'Tunel'> = {
  kolka: 'Kółka',
  zabki: 'Żabki',
  szelki: 'Szelki',
  tasma: 'Taśma',
  tunel: 'Tunel',
};

export function getAdminNoteMeta(noteKey: AdminFormNoteKey | string): AdminNoteMeta {
  if (noteKey === 'pillowcase') {
    return {
      label: 'Poszewka na suwak',
      serviceTab: 'poszewka_na_suwak',
      shortGroup: 'Poszewka',
    };
  }
  if (noteKey === 'custom_service') {
    return {
      label: 'Usługa niestandardowa',
      serviceTab: 'usluga_niestandardowa',
      shortGroup: 'Niestandardowa',
    };
  }
  if (noteKey === 'calculator') {
    return {
      label: 'Kalkulator ogólny',
      serviceTab: 'szycie_zaslon',
      shortGroup: 'Kalkulator',
    };
  }

  const parts = noteKey.split('_');
  if (parts.length === 3) {
    const modeSlug = parts[0] === 'skracanie' ? 'skracanie' : 'szycie';
    const typeLabel = parts[1] === 'firany' ? 'Firany' : 'Zasłony';
    const styleSlug = parts[2] as keyof typeof STYLE_LABELS;
    const styleLabel = STYLE_LABELS[styleSlug] ?? 'Żabki';
    const modeLabel = modeSlug === 'skracanie' ? 'Skracanie' : 'Szycie';
    return {
      label: `${modeLabel} · ${typeLabel} · ${styleLabel}`,
      serviceTab: modeSlug === 'skracanie' ? 'skracanie_gotowca' : 'szycie_zaslon',
      shortGroup: modeLabel,
      mode: modeSlug,
      type: typeLabel,
      style: styleLabel,
    };
  }

  return {
    label: String(noteKey),
    serviceTab: 'szycie_zaslon',
    shortGroup: 'Inne',
  };
}

export function formatShortPolishDateTime(ts: unknown): string {
  if (!ts) return 'Brak daty';
  try {
    const date =
      typeof (ts as { toDate?: () => Date }).toDate === 'function'
        ? (ts as { toDate: () => Date }).toDate()
        : ts instanceof Date
          ? ts
          : typeof ts === 'object' && ts !== null && 'seconds' in ts
            ? new Date((ts as { seconds: number }).seconds * 1000)
            : null;
    if (!date || Number.isNaN(date.getTime())) return 'Brak daty';
    return date.toLocaleString('pl-PL', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Brak daty';
  }
}
