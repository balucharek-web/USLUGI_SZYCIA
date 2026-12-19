import type { ReactNode } from 'react';
import type { QuoteLineItem, StoreRecord } from '../types/domain';
import { formatLineItemQuantity, formatPln } from '../lib/quoteEngine';

/**
 * Shared monochrome A4 print primitives engineered to match src/lib/pdfExport.ts pixel-for-pixel.
 * Used by:
 * - PrintableQuoteSheet (szycie zasłon/firan, skracanie gotowca)
 * - CustomPrintableSheet (usługa niestandardowa)
 * - PillowcaseWorkspace (poszewka na suwak)
 * - PrintableCartSheet (zbiorcza wycena z koszyka klienta)
 */

interface PrintDocumentHeaderProps {
  badge: string;
  subtitle: string;
  store: StoreRecord;
  today: string;
  orderStatusText: string;
}

export function PrintDocumentHeader({
  badge,
  subtitle,
  store,
  today,
  orderStatusText,
}: PrintDocumentHeaderProps) {
  return (
    <header className="border-t-[3.5px] border-black border-b border-neutral-400 pt-2 pb-2 flex items-start justify-between gap-4 shrink-0">
      <div className="min-w-0">
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <h1 className="font-display text-[20px] font-extrabold tracking-tight text-black leading-none">
            Szycie+
          </h1>
          <span className="text-[10px] font-extrabold uppercase tracking-wide text-neutral-900 leading-none">
            {badge}
          </span>
        </div>
        <p className="text-[10.5px] font-normal text-neutral-600 mt-1 leading-tight">{subtitle}</p>
      </div>

      <div className="text-right text-[10.5px] leading-snug shrink-0">
        <div className="font-bold text-black text-[11.5px]">
          Sklep {store.numer} {store.nazwa}
        </div>
        <div className="text-neutral-700">
          Data wystawienia: <span className="tabular-nums">{today}</span>
        </div>
        <div className="font-bold text-black">{orderStatusText}</div>
      </div>
    </header>
  );
}

interface PrintSpecAndNotesProps {
  titleLine?: string;
  detailText?: string;
  notesLabel?: string;
  notesText?: string;
}

export function PrintSpecAndNotes({
  titleLine,
  detailText,
  notesLabel = 'UWAGI DLA KRAWCOWEJ:',
  notesText,
}: PrintSpecAndNotesProps) {
  const cleanTitle = titleLine?.trim();
  const cleanDetail = detailText?.trim();
  const cleanNotes = notesText?.trim();

  if (!cleanTitle && !cleanNotes) return null;

  return (
    <div className="space-y-2 shrink-0">
      {cleanTitle && (
        <section className="rounded border border-neutral-900 bg-neutral-50 px-3 py-2">
          <div className="text-[12px] font-bold text-black leading-snug break-words">
            {cleanTitle}
          </div>
          {cleanDetail && (
            <div className="text-[10.5px] text-neutral-800 mt-0.5 leading-snug break-words">
              {cleanDetail}
            </div>
          )}
        </section>
      )}

      {cleanNotes && (
        <section className="rounded border border-neutral-800 bg-neutral-100 px-3 py-1.5 text-[10.5px] leading-snug">
          <div className="text-[9.5px] font-bold uppercase tracking-wide text-black">
            {notesLabel}
          </div>
          <div className="text-neutral-900 mt-0.5 whitespace-pre-wrap break-words">
            {cleanNotes}
          </div>
        </section>
      )}
    </div>
  );
}

interface PrintCostTableProps {
  items: QuoteLineItem[];
  totalAmount: number;
  totalLabel: string;
  compact?: boolean;
}

export function PrintCostTable({
  items,
  totalAmount,
  totalLabel,
  compact,
}: PrintCostTableProps) {
  const isCompact = compact ?? items.length > 6;
  const rowPad = isCompact ? 'py-1' : 'py-1.5';

  return (
    <section className="shrink-0">
      <table className="w-full text-left border-collapse border border-neutral-900 text-[10.5px]">
        <thead>
          <tr className="bg-neutral-900 text-white text-[10px] font-bold">
            <th className="border border-neutral-900 py-1.5 px-1.5 w-9 text-center">Lp.</th>
            <th className="border border-neutral-900 py-1.5 px-2 w-24">Referencja</th>
            <th className="border border-neutral-900 py-1.5 px-2">Opis pozycji</th>
            <th className="border border-neutral-900 py-1.5 px-2 w-22 text-right">Cena jedn.</th>
            <th className="border border-neutral-900 py-1.5 px-2 w-22 text-right">Ilość</th>
            <th className="border border-neutral-900 py-1.5 px-2 w-26 text-right">Wartość</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={item.id || `${idx}`} className="bg-white">
              <td
                className={`border border-neutral-300 ${rowPad} px-1.5 text-center tabular-nums text-neutral-800`}
              >
                {idx + 1}
              </td>
              <td
                className={`border border-neutral-300 ${rowPad} px-2 font-bold tabular-nums text-black whitespace-nowrap`}
              >
                {item.referencja || '—'}
              </td>
              <td
                className={`border border-neutral-300 ${rowPad} px-2 text-neutral-900 leading-snug`}
              >
                {item.opis}
              </td>
              <td
                className={`border border-neutral-300 ${rowPad} px-2 text-right tabular-nums text-neutral-900 whitespace-nowrap`}
              >
                {formatPln(item.cenaJednostkowa)}
              </td>
              <td
                className={`border border-neutral-300 ${rowPad} px-2 text-right tabular-nums text-neutral-900 whitespace-nowrap`}
              >
                {formatLineItemQuantity(item)}
              </td>
              <td
                className={`border border-neutral-300 ${rowPad} px-2 text-right tabular-nums font-bold text-black whitespace-nowrap`}
              >
                {formatPln(item.suma)}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-neutral-100 border-t-2 border-neutral-900">
            <td
              colSpan={5}
              className="border border-neutral-900 py-1.5 px-2.5 text-right text-[11px] font-extrabold text-black"
            >
              {totalLabel}
            </td>
            <td className="border border-neutral-900 py-1.5 px-2 text-right tabular-nums text-[12.5px] font-extrabold text-black whitespace-nowrap">
              {formatPln(totalAmount)}
            </td>
          </tr>
        </tfoot>
      </table>
    </section>
  );
}

interface PrintVisualFrameProps {
  label: string;
  children: ReactNode;
}

export function PrintVisualFrame({ label, children }: PrintVisualFrameProps) {
  return (
    <section className="flex-1 min-h-0 flex flex-col gap-1">
      <h2 className="text-[10.5px] font-bold uppercase tracking-wide text-black shrink-0">
        {label}
      </h2>
      <div className="flex-1 min-h-0 rounded border border-neutral-400 bg-white flex items-center justify-center overflow-hidden p-2">
        {children}
      </div>
    </section>
  );
}

export function PrintBlankEngineeringGrid({ patternId }: { patternId: string }) {
  return (
    <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">
      <defs>
        <pattern id={patternId} width="18" height="18" patternUnits="userSpaceOnUse">
          <path d="M 18 0 L 0 0 0 18" fill="none" stroke="#d4d4d4" strokeWidth="0.7" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${patternId})`} />
    </svg>
  );
}

interface PrintFooterSignaturesProps {
  noteText: string;
  clientSignatureLabel: string;
  pageNumberLabel?: string;
}

export function PrintFooterSignatures({
  noteText,
  clientSignatureLabel,
  pageNumberLabel,
}: PrintFooterSignaturesProps) {
  return (
    <footer className="pt-2 border-t border-neutral-400 space-y-2 shrink-0">
      <p className="text-[9px] text-neutral-700 leading-snug">{noteText}</p>
      <div className="grid grid-cols-2 gap-14 pt-2">
        <div>
          <div className="border-b border-neutral-800 h-6" />
          <div className="text-[9px] text-neutral-800 mt-1 text-center">
            Podpis doradcy sklepu
          </div>
        </div>
        <div>
          <div className="border-b border-neutral-800 h-6" />
          <div className="text-[9px] text-neutral-800 mt-1 text-center">
            {clientSignatureLabel}
          </div>
        </div>
      </div>
      {pageNumberLabel && (
        <div className="text-right text-[8.5px] text-neutral-500 pt-0.5">{pageNumberLabel}</div>
      )}
    </footer>
  );
}

interface PrintCardPageFooterProps {
  projectNumber: number;
  pageIndex: number;
  totalPages: number;
}

export function PrintCardPageFooter({
  projectNumber,
  pageIndex,
  totalPages,
}: PrintCardPageFooterProps) {
  return (
    <footer className="pt-1.5 border-t border-neutral-300 flex items-center justify-between gap-4 text-[8.5px] text-neutral-600 shrink-0">
      <span>
        Karta techniczna projektu #{projectNumber} · Podsumowanie kosztów całego zlecenia znajduje się na ostatniej stronie.
      </span>
      <span className="tabular-nums whitespace-nowrap">
        Strona {pageIndex} z {totalPages}
      </span>
    </footer>
  );
}
