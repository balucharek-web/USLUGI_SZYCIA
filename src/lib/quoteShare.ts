import { formatPln } from './quoteEngine';
import type { CartProjectItem, SavedProjectRecord } from '../types/domain';
import { formatCartProjectDisplayTitle, getCartGrandTotal } from './cartHelpers';
import { formatPickupDatePl, getProjectPickupDate } from './orderWorkflow';

export function buildSingleQuoteShareText(params: {
  storeNumer: string;
  storeName: string;
  orderNumber?: string;
  serviceLabel: string;
  dimensionsSummary?: string;
  items: Array<{ opis: string; iloscLabel: string; suma: number }>;
  totalAmount: number;
  pickupDate?: string;
  notes?: string;
  includeNotes?: boolean;
}): string {
  const lines: string[] = [];
  lines.push(`Wycena szycia — Sklep ${params.storeNumer} ${params.storeName}`);
  if (params.orderNumber) {
    lines.push(`Nr zlecenia: #${params.orderNumber}`);
  }
  lines.push(`Usługa: ${params.serviceLabel}`);
  if (params.dimensionsSummary) {
    lines.push(`Wymiary: ${params.dimensionsSummary}`);
  }
  if (params.pickupDate) {
    const plDate = formatPickupDatePl(params.pickupDate);
    if (plDate) lines.push(`Planowany odbiór: ${plDate}`);
  }
  lines.push('');
  lines.push('Pozycje:');
  for (const item of params.items.slice(0, 20)) {
    lines.push(`- ${item.opis} (${item.iloscLabel}): ${formatPln(item.suma)}`);
  }
  if (params.items.length > 20) {
    lines.push(`- ...oraz ${params.items.length - 20} innych pozycji`);
  }
  lines.push('');
  lines.push(`RAZEM: ${formatPln(params.totalAmount)}`);
  if (params.includeNotes && params.notes?.trim()) {
    lines.push(`Uwagi: ${params.notes.trim()}`);
  }
  return lines.join('\n');
}

export function buildCartShareText(params: {
  storeNumer: string;
  storeName: string;
  orderNumber?: string;
  items: CartProjectItem[];
  pickupDate?: string;
}): string {
  const lines: string[] = [];
  lines.push(`Zbiorcza wycena szycia — Sklep ${params.storeNumer} ${params.storeName}`);
  if (params.orderNumber) {
    lines.push(`Nr zlecenia: #${params.orderNumber}`);
  }
  if (params.pickupDate) {
    const plDate = formatPickupDatePl(params.pickupDate);
    if (plDate) lines.push(`Planowany odbiór: ${plDate}`);
  }
  lines.push('');
  params.items.forEach((proj, idx) => {
    lines.push(
      `${idx + 1}. ${formatCartProjectDisplayTitle(proj)} — ${formatPln(proj.totalAmount)}`
    );
    if (proj.dimensionsSummary) {
      lines.push(`   ${proj.dimensionsSummary}`);
    }
  });
  lines.push('');
  lines.push(`RAZEM (${params.items.length} poz.): ${formatPln(getCartGrandTotal(params.items))}`);
  return lines.join('\n');
}

export function buildSavedProjectShareText(project: SavedProjectRecord): string {
  const pickupDate = getProjectPickupDate(project);
  return buildSingleQuoteShareText({
    storeNumer: project.storeId.replace(/^store_/, ''),
    storeName: project.storeName,
    orderNumber: project.orderNumber,
    serviceLabel:
      project.formData?.tryb === 'koszyk'
        ? `Koszyk klienta (${Number(project.formData?.projectCount) || 1} poz.)`
        : project.formData?.tryb === 'niestandardowa'
          ? `Usługa niestandardowa${project.formData?.customTitle ? ` · ${String(project.formData.customTitle)}` : ''}`
          : project.formData?.tryb === 'poszewka'
            ? 'Poszewka na suwak'
            : `${project.type} · ${project.style}`,
    items: project.lineItems.map((li) => ({
      opis: li.opis,
      iloscLabel: li.ilosc,
      suma: li.suma,
    })),
    totalAmount: project.totalAmount,
    pickupDate,
    notes: typeof project.formData?.uwagiKrawcowej === 'string' ? project.formData.uwagiKrawcowej : undefined,
    includeNotes: false,
  });
}

export async function shareOrCopyQuoteText(
  text: string,
  title = 'Wycena Szycie+'
): Promise<'shared' | 'copied'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch (err) {
      // User canceled share dialog -> don't silently treat cancel as error if AbortError
      if ((err as { name?: string })?.name === 'AbortError') {
        throw err;
      }
      // Fall through to clipboard copy
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return 'copied';
  }

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
  return 'copied';
}
