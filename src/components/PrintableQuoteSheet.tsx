import type {
  CalculatorFormState,
  CurtainStyle,
  CurtainType,
  QuoteLineItem,
  StoreRecord,
} from '../types/domain';
import { odmianaSztuka } from '../lib/quoteEngine';
import { EYELET_ROD_OFFSET_CM } from '../lib/tailorChecks';
import { CurtainSvgPreview } from './CurtainSvgPreview';
import {
  PrintCostTable,
  PrintDocumentHeader,
  PrintFooterSignatures,
  PrintSpecAndNotes,
  PrintVisualFrame,
} from './UnifiedPrintParts';

interface PrintableQuoteSheetProps {
  store: StoreRecord;
  orderNumber?: string;
  type: CurtainType | null;
  style: CurtainStyle | null;
  form: CalculatorFormState;
  items: QuoteLineItem[];
  totalAmount: number;
  ringsCount: number;
  szelkiCount: number;
}

export function PrintableQuoteSheet({
  store,
  orderNumber,
  type,
  style,
  form,
  items,
  totalAmount,
  ringsCount,
  szelkiCount,
}: PrintableQuoteSheetProps) {
  if (!type || !style || items.length === 0) {
    return null;
  }

  const today = new Date().toLocaleDateString('pl-PL');
  const ilosc = Math.max(1, Math.round(Number(form.iloscZamowienia) || 1));
  const isShortening = form.tryb === 'skracanie';
  const isShorteningTop = isShortening && form.kierunekSkracania === 'gora';
  const isTopRodMeasurement =
    (!isShortening || isShorteningTop) && style === 'Kółka' && form.pomiarKolka === 'drazek';
  const totalWithRodOffset = Math.round((Number(form.wysokosc) || 0) + EYELET_ROD_OFFSET_CM);
  const seamstressNotes = (form.uwagiKrawcowej || '').trim();

  const fabricItem = items.find((i) => i.rowType === 'tkanina' || i.rowType === 'gotowiec');
  const tapeItem = items.find((i) => i.rowType === 'tasma');
  const ringsItem = items.find((i) => i.rowType === 'kolka');

  const badge = isShortening ? 'USŁUGA SKRACANIA GOTOWCA' : 'USŁUGA SZYCIA NA WYMIAR';
  const titleLine = isShortening
    ? `Konfiguracja: Skracanie gotowca (${isShorteningTop ? 'od góry' : 'od dołu'}) · ${type}`
    : `Konfiguracja: ${type} · ${style}`;

  const summaryParts: string[] = [];
  if (isShortening) {
    summaryParts.push(
      `Skracanie gotowca: ${isShorteningTop ? `od góry (nowe zawieszenie: ${style})` : 'od dołu'}`
    );
  }
  summaryParts.push(
    `Szerokość: ${form.szerokosc || '—'} cm`,
    `${isShortening ? 'Wysokość docelowa' : 'Wysokość'}: ${form.wysokosc || '—'} cm`,
    `Ilość: ${ilosc} ${odmianaSztuka(ilosc)}`
  );
  if ((!isShortening || isShorteningTop) && style === 'Kółka') {
    summaryParts.push(
      isTopRodMeasurement
        ? `Pomiar: od góry drążka (+${EYELET_ROD_OFFSET_CM} cm nad rurką → całk. ${totalWithRodOffset} cm)`
        : 'Pomiar: całkowita od górnej krawędzi'
    );
  }
  if (fabricItem) {
    summaryParts.push(
      `${isShortening ? 'Gotowiec' : 'Tkanina'}: ${fabricItem.opis} (Ref. ${fabricItem.referencja})`
    );
  }
  if (tapeItem && (!isShortening || isShorteningTop)) {
    summaryParts.push(`Taśma: ${tapeItem.opis}`);
  }
  if (ringsItem && (!isShortening || isShorteningTop)) {
    summaryParts.push(`Kółka: ${ringsItem.opis}`);
  }

  const orderStatusText = orderNumber ? `Nr zlecenia: #${orderNumber}` : 'Wycena wstępna';

  return (
    <article className="single-print-sheet hidden print:flex print:flex-col print:h-[274mm] print:max-h-[274mm] print:overflow-hidden print:w-full print:bg-white print:text-black print:break-after-avoid">
      <PrintDocumentHeader
        badge={badge}
        subtitle="Wycena i specyfikacja techniczna dla klienta"
        store={store}
        today={today}
        orderStatusText={orderStatusText}
      />

      <div className="flex-1 min-h-0 flex flex-col gap-2.5 py-2.5">
        <PrintSpecAndNotes
          titleLine={titleLine}
          detailText={summaryParts.join(' · ')}
          notesText={seamstressNotes}
        />

        <PrintCostTable items={items} totalAmount={totalAmount} totalLabel="SUMA BRUTTO:" />

        <PrintVisualFrame label="WIZUALIZACJA TECHNICZNA / SZKIC">
          <div className="w-full h-full flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:max-h-full">
            <CurtainSvgPreview
              type={type}
              style={style}
              form={form}
              ringsCount={ringsCount}
              szelkiCount={szelkiCount}
              bare
              visible
              monochrome
            />
          </div>
        </PrintVisualFrame>
      </div>

      <PrintFooterSignatures
        noteText="Wycena ma charakter kalkulacyjny na podstawie podanych wymiarów i wybranych materiałów. Prosimy o sprawdzenie wymiarów oraz pozycji kosztorysu przed akceptacją zlecenia."
        clientSignatureLabel="Podpis klienta (akceptacja wymiarów i kosztorysu)"
      />
    </article>
  );
}
