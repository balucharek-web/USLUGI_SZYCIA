import type { QuoteLineItem, StoreRecord } from '../types/domain';
import { odmianaSztuka } from '../lib/quoteEngine';
import {
  PrintBlankEngineeringGrid,
  PrintCostTable,
  PrintDocumentHeader,
  PrintFooterSignatures,
  PrintSpecAndNotes,
  PrintVisualFrame,
} from './UnifiedPrintParts';

interface CustomPrintableSheetProps {
  store: StoreRecord;
  orderNumber?: string;
  title: string;
  dimensionsText: string;
  notes: string;
  quantity: number;
  items: QuoteLineItem[];
  totalAmount: number;
  sketchImageUrl: string | null;
}

export function CustomPrintableSheet({
  store,
  orderNumber,
  title,
  dimensionsText,
  notes,
  quantity,
  items,
  totalAmount,
  sketchImageUrl,
}: CustomPrintableSheetProps) {
  if (items.length === 0) {
    return null;
  }

  const today = new Date().toLocaleDateString('pl-PL');
  const ilosc = Math.max(1, Math.round(quantity || 1));
  const cleanTitle = title.trim() || 'Usługa krawiecka niestandardowa';
  const cleanDims = dimensionsText.trim();

  const detailParts: string[] = [];
  if (cleanDims) detailParts.push(`Wymiary / parametry: ${cleanDims}`);
  detailParts.push(`Ilość: ${ilosc} ${odmianaSztuka(ilosc)}`);

  const orderStatusText = orderNumber ? `Nr zlecenia: #${orderNumber}` : 'Wycena wstępna';

  return (
    <article className="single-print-sheet hidden print:flex print:flex-col print:h-[274mm] print:max-h-[274mm] print:overflow-hidden print:w-full print:bg-white print:text-black print:break-after-avoid">
      <PrintDocumentHeader
        badge="USŁUGA NIESTANDARDOWA"
        subtitle="Wycena i specyfikacja zlecenia indywidualnego"
        store={store}
        today={today}
        orderStatusText={orderStatusText}
      />

      <div className="flex-1 min-h-0 flex flex-col gap-2.5 py-2.5">
        <PrintSpecAndNotes
          titleLine={`Przedmiot zlecenia: ${cleanTitle}`}
          detailText={detailParts.join(' · ')}
          notesText={notes}
        />

        <PrintCostTable
          items={items}
          totalAmount={totalAmount}
          totalLabel={`SUMA BRUTTO (${ilosc} ${odmianaSztuka(ilosc)}):`}
        />

        <PrintVisualFrame
          label={
            sketchImageUrl
              ? 'WIZUALIZACJA TECHNICZNA / ZAŁĄCZONY SZKIC'
              : 'SZKIC TECHNICZNY / RYSUNEK ODRĘCZNY (MIEJSCE NA NOTATKI)'
          }
        >
          {sketchImageUrl ? (
            <img
              src={sketchImageUrl}
              alt="Szkic techniczny zlecenia"
              className="w-full h-full object-contain grayscale contrast-115"
            />
          ) : (
            <PrintBlankEngineeringGrid patternId="printBlankGrid" />
          )}
        </PrintVisualFrame>
      </div>

      <PrintFooterSignatures
        noteText="Wycena ma charakter kalkulacyjny na podstawie podanych parametrów i wybranych materiałów. Prosimy o sprawdzenie zakresu prac, wymiarów oraz pozycji kosztorysu przed akceptacją zlecenia."
        clientSignatureLabel="Podpis klienta (akceptacja zakresu i kosztorysu)"
      />
    </article>
  );
}
